/**
 * Test double for code that talks to the API over a global `fetch` (the server
 * side of the auth flow).
 *
 * jsdom has neither `fetch`, `Response` nor `TextDecoder`, so the global `fetch`
 * is replaced for the length of each test and the answers are plain objects
 * carrying only what the code under test reads.
 *
 * Not named `use*`: `installFakeFetch` registers Jest hooks, it is not a React
 * hook, and the hooks lint rule would otherwise reject it at module level.
 */
import { TextDecoder as NodeTextDecoder } from 'util';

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
