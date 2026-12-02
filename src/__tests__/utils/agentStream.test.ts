/**
 * Client of the reading-agent stream (`POST .../ask/stream`): the request the
 * backend expects, the one replay after a renewed session, the way a refusal
 * reaches the caller, and the SSE reader that turns frames into handler calls.
 *
 * `fetch` is the shared fake (`installFakeFetch`) and answers are the plain
 * objects of `fetchDoubles`; `refreshSession` and `redirectToSignIn` are
 * stubbed, the renewal and the redirect themselves are covered with the auth
 * client.
 */
import { TextEncoder } from 'util';
import { parseSseChunk, streamAgentAnswer } from '@/utils/agentStream';
import type { AgentAskBody, AgentStreamHandlers } from '@/utils/agentStream';
import { redirectToSignIn, refreshSession } from '@/utils/auth/client';
import { apiErrorMessage, isAiQuotaExhausted } from '@/utils/plan';
import { installFakeFetch, refusal, sseResponse } from '@/test-utils/fetchDoubles';

jest.mock('@/utils/auth/client', () => ({
  ...jest.requireActual('@/utils/auth/client'),
  refreshSession: jest.fn(),
  redirectToSignIn: jest.fn(),
}));

const refresh = refreshSession as jest.MockedFunction<typeof refreshSession>;
const signIn = redirectToSignIn as jest.MockedFunction<typeof redirectToSignIn>;
const fetchMock = installFakeFetch('http://api.example.test/api/v1');

const BODY: AgentAskBody = {
  question: 'Which pathways drive the response?',
  thresholds: { padj: 0.05, logfc: 1 },
  language: 'en',
};

/** One SSE frame as the backend writes it: the event name, then the JSON repeating the `type`. */
function frame(type: string, payload: Record<string, unknown> = {}): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`;
}

const DONE = frame('done', { tools_used: 0 });

/** The reader the fake stream hands out, to see whether it was cancelled. */
function readerOf(response: Response) {
  return (response.body as ReadableStream<Uint8Array>).getReader();
}

function abortError(): Error {
  return Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
}

beforeEach(() => {
  refresh.mockReset();
  signIn.mockReset();
});

describe('parseSseChunk', () => {
  it('returns the complete frames and keeps the unfinished tail', () => {
    const { events, rest } = parseSseChunk(
      `${frame('token', { text: 'a' })}${frame('token', { text: 'b' })}event: token\ndata: {"ty`,
    );
    expect(events).toEqual([
      { type: 'token', text: 'a' },
      { type: 'token', text: 'b' },
    ]);
    expect(rest).toBe('event: token\ndata: {"ty');
  });

  it('falls back to the event line when the payload carries no type', () => {
    const { events } = parseSseChunk('event: status\ndata: {"phase":"retrieving"}\n\n');
    expect(events).toEqual([{ type: 'status', phase: 'retrieving' }]);
  });

  it('drops frames that are not JSON objects and comments without data', () => {
    const { events, rest } = parseSseChunk(
      ': keep-alive\n\ndata: not json\n\ndata: 42\n\ndata: [1]\n\ndata: null\n\n',
    );
    expect(events).toEqual([]);
    expect(rest).toBe('');
  });

  it('accepts CRLF line endings', () => {
    const { events } = parseSseChunk('event: token\r\ndata: {"type":"token","text":"x"}\r\n\r\n');
    expect(events).toEqual([{ type: 'token', text: 'x' }]);
  });
});

describe('streamAgentAnswer: reading the stream', () => {
  it('parses frames split across chunks', async () => {
    const whole = frame('token', { text: 'hello world' });
    const cut = whole.indexOf('wor');
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('status', { phase: 'retrieving' }) + whole.slice(0, cut),
        whole.slice(cut) + DONE,
      ]),
    );
    const onStatus = jest.fn();
    const onToken = jest.fn();

    const result = await streamAgentAnswer('d1', 'c1', BODY, { onStatus, onToken });

    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenCalledWith('retrieving');
    expect(onToken).toHaveBeenCalledTimes(1);
    expect(onToken).toHaveBeenCalledWith('hello world');
    expect(result).toEqual({ completed: true });
  });

  it('keeps a multi-byte character cut between two reads', async () => {
    const bytes = new TextEncoder().encode(frame('token', { text: 'régulation' }));
    const cut = bytes.indexOf(0xc3) + 1; // between the two bytes of "é"
    fetchMock.mockResolvedValueOnce(sseResponse([bytes.slice(0, cut), bytes.slice(cut), DONE]));
    const onToken = jest.fn();

    await streamAgentAnswer('d1', 'c1', BODY, { onToken });

    expect(onToken).toHaveBeenCalledTimes(1);
    expect(onToken).toHaveBeenCalledWith('régulation');
  });

  it('ignores keep-alive comments', async () => {
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('token', { text: 'a' }),
        ': keep-alive\n\n',
        frame('token', { text: 'b' }),
        ': keep-alive\n\n',
        DONE,
      ]),
    );
    const onToken = jest.fn();

    const result = await streamAgentAnswer('d1', 'c1', BODY, { onToken });

    expect(onToken.mock.calls).toEqual([['a'], ['b']]);
    expect(result.completed).toBe(true);
  });

  it('dispatches each event type to its handler', async () => {
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('status', { phase: 'planning' }),
        frame('tool_call', { tool: 'get_deg_summary', args: { padj: 0.05 } }),
        frame('token', { text: 'draft' }),
        frame('grounded', { text: 'checked', sentences_removed: 2 }),
        frame('error', { message: 'one tool failed', recoverable: true }),
        DONE,
      ]),
    );
    const handlers: Required<AgentStreamHandlers> = {
      onStatus: jest.fn(),
      onToolCall: jest.fn(),
      onToken: jest.fn(),
      onGrounded: jest.fn(),
      onError: jest.fn(),
    };

    await streamAgentAnswer('d1', 'c1', BODY, handlers);

    expect(handlers.onStatus).toHaveBeenCalledWith('planning');
    expect(handlers.onToolCall).toHaveBeenCalledWith({
      tool: 'get_deg_summary',
      args: { padj: 0.05 },
    });
    expect(handlers.onToken).toHaveBeenCalledWith('draft');
    expect(handlers.onGrounded).toHaveBeenCalledWith('checked', 2);
    expect(handlers.onError).toHaveBeenCalledWith('one tool failed', true);
  });

  it('keeps reading after an error event', async () => {
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('error', { message: 'tool failed', recoverable: true }),
        frame('grounded', { text: 'kept', sentences_removed: 1 }),
        frame('token', { text: 'more' }),
        DONE,
      ]),
    );
    const order: string[] = [];

    const result = await streamAgentAnswer('d1', 'c1', BODY, {
      onError: () => order.push('error'),
      onGrounded: () => order.push('grounded'),
      onToken: () => order.push('token'),
    });

    expect(order).toEqual(['error', 'grounded', 'token']);
    expect(result.completed).toBe(true);
  });

  it('reports a stream that ends without done, without throwing', async () => {
    fetchMock.mockResolvedValueOnce(sseResponse([frame('token', { text: 'cut short' })]));
    const onToken = jest.fn();

    await expect(streamAgentAnswer('d1', 'c1', BODY, { onToken })).resolves.toEqual({
      completed: false,
    });
    expect(onToken).toHaveBeenCalledWith('cut short');
  });

  it('works with no handler at all', async () => {
    fetchMock.mockResolvedValueOnce(
      sseResponse([frame('status', { phase: 'x' }), frame('token', { text: 'y' }), DONE]),
    );
    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).resolves.toEqual({ completed: true });
  });

  it('stops at done and closes a stream that stays open', async () => {
    const response = sseResponse([frame('token', { text: 'a' }), DONE], { open: true });
    fetchMock.mockResolvedValueOnce(response);

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).resolves.toEqual({ completed: true });
    expect(readerOf(response).cancel).toHaveBeenCalledTimes(1);
  });

  it('drops what comes after done', async () => {
    fetchMock.mockResolvedValueOnce(
      sseResponse([DONE + frame('token', { text: 'late' }), frame('token', { text: 'later' })]),
    );
    const onToken = jest.fn();

    await expect(streamAgentAnswer('d1', 'c1', BODY, { onToken })).resolves.toEqual({
      completed: true,
    });
    expect(onToken).not.toHaveBeenCalled();
  });

  it('cancels the reader when the stream ends without done', async () => {
    const response = sseResponse([frame('token', { text: 'a' })]);
    fetchMock.mockResolvedValueOnce(response);

    await streamAgentAnswer('d1', 'c1', BODY, {});

    expect(readerOf(response).cancel).toHaveBeenCalledTimes(1);
  });

  it('cancels the reader when a handler throws', async () => {
    const response = sseResponse([frame('token', { text: 'a' }), DONE], { open: true });
    fetchMock.mockResolvedValueOnce(response);
    const boom = new Error('boom');

    await expect(
      streamAgentAnswer('d1', 'c1', BODY, {
        onToken: () => {
          throw boom;
        },
      }),
    ).rejects.toBe(boom);
    expect(readerOf(response).cancel).toHaveBeenCalledTimes(1);
  });

  it('cancels the reader when the read itself fails', async () => {
    const response = sseResponse([]);
    const reader = readerOf(response);
    const cut = new Error('connection reset');
    (reader as unknown as { read: () => Promise<never> }).read = () => Promise.reject(cut);
    fetchMock.mockResolvedValueOnce(response);

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toBe(cut);
    expect(reader.cancel).toHaveBeenCalledTimes(1);
  });
});

describe('streamAgentAnswer: the request', () => {
  it('sends the request the backend expects', async () => {
    fetchMock.mockResolvedValueOnce(sseResponse([DONE]));

    await streamAgentAnswer('d1', 'c 1/x', BODY, {});

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.example.test/api/v1/datasets/d1/comparisons/c%201%2Fx/ask/stream');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-GenoLens-Client']).toBe('web');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual(BODY);
  });

  it('passes the abort signal', async () => {
    fetchMock.mockResolvedValueOnce(sseResponse([DONE]));
    const controller = new AbortController();

    await streamAgentAnswer('d1', 'c1', BODY, {}, controller.signal);

    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('lets an aborted call reject as fetch does', async () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });
    fetchMock.mockRejectedValueOnce(aborted);

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toBe(aborted);
    expect(refresh).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });
});

describe('streamAgentAnswer: a session that has expired', () => {
  it('replays once after a refreshed session', async () => {
    refresh.mockResolvedValueOnce(true);
    fetchMock
      .mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'))
      .mockResolvedValueOnce(sseResponse([frame('token', { text: 'back' }), DONE]));
    const onToken = jest.fn();

    const result = await streamAgentAnswer('d1', 'c1', BODY, { onToken });

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
    expect(onToken).toHaveBeenCalledWith('back');
    expect(result.completed).toBe(true);
  });

  it('replays after the pre-launch API answers 403 "Not authenticated"', async () => {
    refresh.mockResolvedValueOnce(true);
    fetchMock
      .mockResolvedValueOnce(refusal(403, '{"detail":"Not authenticated"}'))
      .mockResolvedValueOnce(sseResponse([DONE]));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).resolves.toEqual({ completed: true });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('gives up after one replay', async () => {
    refresh.mockResolvedValueOnce(true);
    fetchMock
      .mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'))
      .mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('does not replay when the renewal is refused', async () => {
    refresh.mockResolvedValueOnce(false);
    fetchMock.mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toEqual({
      status: 401,
      detail: 'Token expired',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('does not renew for a refusal that is not a sign-out', async () => {
    fetchMock.mockResolvedValueOnce(refusal(403, '{"detail":"csrf_header_missing"}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toEqual({
      status: 403,
      detail: 'csrf_header_missing',
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
  });

  it('does not send the visitor away once the session is renewed', async () => {
    refresh.mockResolvedValueOnce(true);
    fetchMock
      .mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'))
      .mockResolvedValueOnce(refusal(429, '{"detail":{"error":"ai_quota_exhausted"}}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toMatchObject({ status: 429 });
    expect(signIn).not.toHaveBeenCalled();
  });

  it('is not renewed nor redirected when abandoned while the refusal is read', async () => {
    const controller = new AbortController();
    const aborted = abortError();
    const unreadable = {
      ...refusal(401, ''),
      text: () => {
        controller.abort();
        return Promise.reject(aborted);
      },
    } as unknown as Response;
    fetchMock.mockResolvedValueOnce(unreadable);

    await expect(streamAgentAnswer('d1', 'c1', BODY, {}, controller.signal)).rejects.toBe(aborted);
    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
  });

  it('is not renewed when abandoned after the refusal was read', async () => {
    const controller = new AbortController();
    const refused = refusal(401, '{"detail":"Token expired"}');
    fetchMock.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve(refused);
    });

    await expect(
      streamAgentAnswer('d1', 'c1', BODY, {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(refresh).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });

  it('is not replayed nor redirected when abandoned during the renewal', async () => {
    const controller = new AbortController();
    refresh.mockImplementationOnce(async () => {
      controller.abort();
      return true;
    });
    fetchMock.mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'));

    await expect(
      streamAgentAnswer('d1', 'c1', BODY, {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
  });

  it('is not redirected when abandoned during a renewal that fails', async () => {
    const controller = new AbortController();
    refresh.mockImplementationOnce(async () => {
      controller.abort();
      return false;
    });
    fetchMock.mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'));

    await expect(
      streamAgentAnswer('d1', 'c1', BODY, {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(signIn).not.toHaveBeenCalled();
  });
});

describe('streamAgentAnswer: a refusal', () => {
  it('rejects with the backend detail', async () => {
    fetchMock.mockResolvedValueOnce(
      refusal(429, '{"detail":{"error":"ai_quota_exhausted","message":"No AI requests left"}}'),
    );

    const failure = await streamAgentAnswer('d1', 'c1', BODY, {}).catch((err: unknown) => err);

    expect(failure).toEqual({
      status: 429,
      detail: { error: 'ai_quota_exhausted', message: 'No AI requests left' },
    });
    expect(isAiQuotaExhausted(failure)).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });

  // As axios does: a body that is not the API's JSON has no `detail`, so `apiErrorMessage` never
  // shows a gateway page or a server's plain text as the API's own words.
  it('keeps the text of a body that is not JSON apart from the detail', async () => {
    fetchMock.mockResolvedValueOnce(refusal(502, '<html>Bad gateway</html>'));

    const failure = await streamAgentAnswer('d1', 'c1', BODY, {}).catch((err: unknown) => err);

    expect(failure).toStrictEqual({
      status: 502,
      detail: undefined,
      text: '<html>Bad gateway</html>',
    });
    expect(apiErrorMessage(failure)).toBeUndefined();
  });

  it('keeps the text of a JSON body that has no detail apart from the detail', async () => {
    fetchMock.mockResolvedValueOnce(refusal(500, '{"error":"boom"}'));

    const failure = await streamAgentAnswer('d1', 'c1', BODY, {}).catch((err: unknown) => err);

    expect(failure).toStrictEqual({ status: 500, detail: undefined, text: '{"error":"boom"}' });
    expect(apiErrorMessage(failure)).toBeUndefined();
  });

  it("passes the API's own message through", async () => {
    fetchMock.mockResolvedValueOnce(refusal(400, '{"detail":"Question too long"}'));

    const failure = await streamAgentAnswer('d1', 'c1', BODY, {}).catch((err: unknown) => err);

    expect(failure).toStrictEqual({ status: 400, detail: 'Question too long' });
    expect(apiErrorMessage(failure)).toBe('Question too long');
  });
});
