import { apiBaseUrl, isSignedOut, refreshSession } from '@/utils/auth/client';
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
 * replayed.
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
 * `apiErrorMessage`): `detail` is the body's `detail` when it is JSON, its text
 * otherwise. An unreachable API or an aborted call rejects as `fetch` does.
 */
export interface AgentStreamFailure {
  status: number;
  detail: unknown;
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

async function failureOf(response: Response): Promise<AgentStreamFailure> {
  const raw = await response.text().catch(() => '');
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && parsed.detail !== undefined) {
      return { status: response.status, detail: parsed.detail };
    }
  } catch {
    // Not JSON (a gateway page, say): the text is the detail.
  }
  return { status: response.status, detail: raw };
}

/**
 * Sends the question; a signed-out answer renews the session and replays the
 * call once. A refusal that survives that rejects as an `AgentStreamFailure`.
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

  const failure = await failureOf(response);
  if (!isSignedOut(failure.status, failure.detail) || !(await refreshSession())) throw failure;

  response = await send();
  if (response.ok) return response;
  throw await failureOf(response);
}

/**
 * Asks the reading agent a question and feeds each event of its answer to the
 * handlers as it arrives. Resolves once the stream has ended: `completed` is
 * whether the closing `done` was received, so a connection cut short is a
 * `false`, not an exception. Rejects with an `AgentStreamFailure` when the API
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

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    // `stream: true` keeps a multi-byte character cut between two reads whole.
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseChunk(buffer);
    buffer = parsed.rest;
    for (const event of parsed.events) {
      if (dispatch(event, handlers)) completed = true;
    }
  }
  return { completed };
}
