/**
 * Test doubles for code that talks to the API over a global `fetch` (the server
 * side of the auth flow, the reading-agent stream).
 *
 * jsdom has neither `fetch`, `Response` nor `TextDecoder`, so the global `fetch`
 * is replaced for the length of each test and the answers are plain objects
 * carrying only what the code under test reads.
 *
 * Not named `use*`: `installFakeFetch` registers Jest hooks, it is not a React
 * hook, and the hooks lint rule would otherwise reject it at module level.
 */
import { TextDecoder as NodeTextDecoder, TextEncoder as NodeTextEncoder } from 'util';

/** A refused call: what the code reads is the status and the body text. */
export function refusal(status: number, body: string): Response {
  return {
    ok: false,
    status,
    body: null,
    text: () => Promise.resolve(body),
    json: () => Promise.resolve(JSON.parse(body)),
    clone() {
      return this;
    },
  } as unknown as Response;
}

/**
 * A 200 answer streaming the given chunks, one `read()` each. A string is
 * encoded as UTF-8; raw bytes pass through, so a test can cut a multi-byte
 * character between two reads.
 *
 * `getReader()` always returns the same reader, whose `cancel` is a `jest.fn`:
 * a test reads it back with `response.body.getReader()` to see whether the code
 * under test closed the stream. By default the stream ends after the last
 * chunk; with `open` it stays open, as a proxy holding the socket would: the
 * next `read()` waits until `cancel()` is called.
 */
export function sseResponse(
  chunks: Array<string | Uint8Array>,
  options: { open?: boolean } = {},
): Response {
  const encoder = new NodeTextEncoder();
  const queue = chunks.map((chunk) => (typeof chunk === 'string' ? encoder.encode(chunk) : chunk));
  const ended = { done: true, value: undefined };
  let cancelled = false;
  let release: (() => void) | undefined;

  const reader = {
    read: (): Promise<{ done: boolean; value: Uint8Array | undefined }> => {
      if (cancelled) return Promise.resolve(ended);
      if (queue.length) return Promise.resolve({ done: false, value: queue.shift() });
      if (!options.open) return Promise.resolve(ended);
      return new Promise((resolve) => {
        release = () => resolve(ended);
      });
    },
    cancel: jest.fn(() => {
      cancelled = true;
      release?.();
      return Promise.resolve();
    }),
  };

  return {
    ok: true,
    status: 200,
    body: { getReader: () => reader },
  } as unknown as Response;
}

const globals = globalThis as unknown as Record<string, unknown>;

/** Puts a global back as it was, removing it when there was none (jsdom has no `fetch`). */
function restoreGlobal(name: string, value: unknown): void {
  if (value === undefined) delete globals[name];
  else globals[name] = value;
}

/**
 * Call once at the top of a test file. For each test it points
 * `NEXT_PUBLIC_API_URL` at `apiUrl`, replaces the global `fetch` with a fresh
 * mock (returned: queue answers on it) and provides Node's `TextDecoder`, which
 * the stream readers need; afterwards it puts all three back.
 */
export function installFakeFetch(apiUrl: string): jest.Mock {
  const fetchMock = jest.fn();
  let saved: { fetch: unknown; textDecoder: unknown; apiUrl: string | undefined };

  beforeEach(() => {
    saved = {
      fetch: globals.fetch,
      textDecoder: globals.TextDecoder,
      apiUrl: process.env.NEXT_PUBLIC_API_URL,
    };
    process.env.NEXT_PUBLIC_API_URL = apiUrl;
    fetchMock.mockReset();
    globals.fetch = fetchMock;
    globals.TextDecoder = NodeTextDecoder;
  });

  afterEach(() => {
    restoreGlobal('fetch', saved.fetch);
    restoreGlobal('TextDecoder', saved.textDecoder);
    if (saved.apiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = saved.apiUrl;
  });

  return fetchMock;
}
