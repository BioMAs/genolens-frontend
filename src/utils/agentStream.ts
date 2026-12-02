import { apiBaseUrl, isSignedOut, redirectToSignIn, refreshSession } from '@/utils/auth/client';
import { CLIENT_HEADER, CLIENT_NAME } from '@/utils/auth/constants';

/**
 * Browser client of the reading-page question agent:
 * `POST /datasets/{id}/comparisons/{comparison}/ask/stream`, answered as a
 * Server-Sent Events stream. A frame is `event: <type>\ndata: <json>\n\n`, the
 * JSON repeating the type; `: keep-alive` comments keep an idle connection open.
 *
 * It is a `fetch`, not axios, because axios cannot hand over a body as it
 * arrives. The session travels in cookies, with the same header the axios
 * instance sends; a session that has just expired is renewed once and the call
 * replayed, and one that cannot be renewed sends the visitor to the sign-in
 * page, as the axios instance does.
 */

export interface AgentToolCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface AgentAskBody {
  question: string;
  thresholds?: { padj: number; logfc: number };
  language: 'fr' | 'en';
}

export interface AgentStreamHandlers {
  /** The agent moved to another phase of its work. */
  onStatus?: (phase: string) => void;
  /** The agent is querying one of its tools. */
  onToolCall?: (call: AgentToolCall) => void;
  /** A piece of the draft answer. */
  onToken?: (text: string) => void;
  /** The answer once checked against the data: it replaces the draft. */
  onGrounded?: (text: string, sentencesRemoved: number) => void;
  /** The agent hit a problem; the stream goes on, it may still end well. */
  onError?: (message: string, recoverable: boolean) => void;
}

/**
 * What `streamAgentAnswer` rejects with when the API refuses the call. A plain
 * `{ status, detail }`, the shape `src/utils/plan.ts` reads (`isAiQuotaExhausted`,
 * `apiErrorMessage`): `detail` is the `detail` of the API's JSON body. As with
 * axios, a body that is not the API's JSON (a gateway page, a server's plain
 * text) has no `detail`, so it is never shown as the API's own words; its text
 * is kept apart, in `text`. An unreachable API or an aborted call rejects as `fetch` does.
 */
export interface AgentStreamFailure {
  status: number;
  detail: unknown;
  /** The body as received, when it carried no JSON `detail`. */
  text?: string;
}

type AgentEvent = Record<string, unknown>;

const isRecord = (value: unknown): value is AgentEvent =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Splits what has been received so far into complete events and the unfinished
 * tail, to be put back in front of the next chunk. Comment lines (`:`) and
 * frames that are not a JSON object are dropped. The `type` is the JSON's own,
 * the `event:` line standing in when the JSON has none.
 */
export function parseSseChunk(buffer: string): { events: AgentEvent[]; rest: string } {
  // Frames end on a blank line; the CRLF form is part of the SSE format.
  const frames = buffer.split(/\r?\n\r?\n/);
  const rest = frames.pop() ?? '';
  const events: AgentEvent[] = [];

  for (const frame of frames) {
    let eventName: string | undefined;
    const data: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length === 0) continue;

    let payload: unknown;
    try {
      payload = JSON.parse(data.join('\n'));
    } catch {
      continue; // malformed frame
    }
    if (!isRecord(payload)) continue;
    const typed = payload.type === undefined && eventName;
    events.push(typed ? { ...payload, type: eventName } : payload);
  }
  return { events, rest };
}

/** Calls the handler that wants `event`. `true` for the closing `done`. */
function dispatch(event: AgentEvent, handlers: AgentStreamHandlers): boolean {
  switch (event.type) {
    case 'status':
      if (typeof event.phase === 'string') handlers.onStatus?.(event.phase);
      break;
    case 'tool_call':
      if (typeof event.tool === 'string') {
        handlers.onToolCall?.({ tool: event.tool, args: isRecord(event.args) ? event.args : {} });
      }
      break;
    case 'token':
      if (typeof event.text === 'string') handlers.onToken?.(event.text);
      break;
    case 'grounded':
      if (typeof event.text === 'string') {
        const removed = typeof event.sentences_removed === 'number' ? event.sentences_removed : 0;
        handlers.onGrounded?.(event.text, removed);
      }
      break;
    case 'error':
      handlers.onError?.(
        typeof event.message === 'string' ? event.message : '',
        event.recoverable === true,
      );
      break;
    case 'done':
      return true;
  }
  return false;
}

/** Rejects an abandoned call with the signal's own reason, as `fetch` does. */
function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
  }
}

/**
 * The refusal behind a non-2xx answer. A body that cannot be read counts as
 * empty, unless the call was abandoned meanwhile: that is an abort, not a refusal.
 */
async function failureOf(
  response: Response,
  signal: AbortSignal | undefined,
): Promise<AgentStreamFailure> {
  let raw = '';
  try {
    raw = await response.text();
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && parsed.detail !== undefined) {
      return { status: response.status, detail: parsed.detail };
    }
  } catch {
    // Not JSON (a gateway page, say): no detail, as axios would read it.
  }
  return { status: response.status, detail: undefined, text: raw };
}

/**
 * Sends the question. A signed-out answer renews the session and replays the
 * call once; a session that stays signed out (renewal refused, or the replay
 * refused again) sends the visitor to the sign-in page. Every refusal rejects
 * as an `AgentStreamFailure`. A call abandoned through `signal` is never
 * renewed, replayed nor redirected: it rejects as an abort.
 */
async function openStream(
  url: string,
  body: AgentAskBody,
  signal: AbortSignal | undefined,
): Promise<Response> {
  const send = () =>
    fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        [CLIENT_HEADER]: CLIENT_NAME,
      },
      body: JSON.stringify(body),
      signal,
    });

  let response = await send();
  if (response.ok) return response;

  const failure = await failureOf(response, signal);
  if (!isSignedOut(failure.status, failure.detail)) throw failure;

  throwIfAborted(signal);
  const renewed = await refreshSession();
  throwIfAborted(signal);
  if (!renewed) {
    redirectToSignIn();
    throw failure;
  }

  response = await send();
  if (response.ok) return response;
  const replayed = await failureOf(response, signal);
  if (isSignedOut(replayed.status, replayed.detail)) redirectToSignIn();
  throw replayed;
}

/**
 * Asks the reading agent a question and feeds each event of its answer to the
 * handlers as it arrives. Resolves as soon as the closing `done` is received
 * (events behind it are dropped) or the stream ends: `completed` is whether
 * `done` came, so a connection cut short is a `false`, not an exception. An
 * `error` event does not end the read: the agent may still finish.
 *
 * The reader is cancelled however the call ends, a handler that throws
 * included: an open connection would keep the agent running, and spending, for
 * a reader that has left. Rejects with an `AgentStreamFailure` when the API
 * refuses the call (a 429 `ai_quota_exhausted` before any event, for instance).
 * `signal` abandons the call.
 */
export async function streamAgentAnswer(
  datasetId: string,
  comparisonName: string,
  body: AgentAskBody,
  handlers: AgentStreamHandlers,
  signal?: AbortSignal,
): Promise<{ completed: boolean }> {
  const url =
    `${apiBaseUrl()}/datasets/${encodeURIComponent(datasetId)}` +
    `/comparisons/${encodeURIComponent(comparisonName)}/ask/stream`;
  const response = await openStream(url, body, signal);
  if (!response.body) return { completed: false };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completed = false;

  try {
    while (!completed) {
      const { done, value } = await reader.read();
      if (done) break;
      // `stream: true` keeps a multi-byte character cut between two reads whole.
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer);
      buffer = parsed.rest;
      for (const event of parsed.events) {
        if (dispatch(event, handlers)) {
          completed = true;
          break;
        }
      }
    }
  } finally {
    // Closes the connection when it is still open; a finished stream makes this a no-op.
    reader.cancel().catch(() => {});
  }
  return { completed };
}
