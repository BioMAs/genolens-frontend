/**
 * Client of the reading-agent stream (`POST .../ask/stream`): the request the
 * backend expects, the one replay after a renewed session, the way a refusal
 * reaches the caller, and the SSE reader that turns frames into handler calls.
 *
 * `fetch` is the shared fake (`installFakeFetch`) and answers are the plain
 * objects of `fetchDoubles`; `refreshSession` is stubbed, the renewal itself
 * is covered with the auth client.
 */
import { TextEncoder } from 'util';
import { parseSseChunk, streamAgentAnswer } from '@/utils/agentStream';
import type { AgentAskBody, AgentStreamHandlers } from '@/utils/agentStream';
import { refreshSession } from '@/utils/auth/client';
import { isAiQuotaExhausted } from '@/utils/plan';
import { installFakeFetch, refusal, sseResponse } from '@/test-utils/fetchDoubles';

jest.mock('@/utils/auth/client', () => ({
  ...jest.requireActual('@/utils/auth/client'),
  refreshSession: jest.fn(),
}));

const refresh = refreshSession as jest.MockedFunction<typeof refreshSession>;
const fetchMock = installFakeFetch('http://api.example.test/api/v1');

const BODY: AgentAskBody = {
  question: 'Which pathways drive the response?',
  thresholds: { padj: 0.05, logfc: 1 },
  language: 'en',
};

/** One SSE frame as the backend writes it: the event name, then the JSON, which repeats the `type`. */
function frame(type: string, payload: Record<string, unknown> = {}): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`;
}

const DONE = frame('done', { tools_used: 0 });

beforeEach(() => {
  refresh.mockReset();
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
  });

  it('does not replay when the renewal is refused', async () => {
    refresh.mockResolvedValueOnce(false);
    fetchMock.mockResolvedValueOnce(refusal(401, '{"detail":"Token expired"}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toEqual({
      status: 401,
      detail: 'Token expired',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not renew for a refusal that is not a sign-out', async () => {
    fetchMock.mockResolvedValueOnce(refusal(403, '{"detail":"csrf_header_missing"}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toEqual({
      status: 403,
      detail: 'csrf_header_missing',
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
  });

  it('keeps the text of a body that is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(refusal(502, '<html>Bad gateway</html>'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toEqual({
      status: 502,
      detail: '<html>Bad gateway</html>',
    });
  });

  it('keeps the text of a JSON body that has no detail', async () => {
    fetchMock.mockResolvedValueOnce(refusal(500, '{"error":"boom"}'));

    await expect(streamAgentAnswer('d1', 'c1', BODY, {})).rejects.toEqual({
      status: 500,
      detail: '{"error":"boom"}',
    });
  });
});
