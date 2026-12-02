/**
 * Après une génération réussie, la lecture IA que la page de lecture affiche en réponse 4 doit se
 * mettre à jour : `AIInterpretationPanel` invalide l'entrée de `useSavedInterpretation`.
 *
 * Sans cela, la réponse 4 resterait sur « Not written yet » jusqu'à l'expiration de l'entrée
 * (une minute), alors que le texte vient d'être écrit juste au-dessus.
 *
 * La boîte « Ask a Question » passe par l'agent de lecture (`POST …/ask/stream`, en SSE) : le
 * texte vérifié remplace le brouillon, les sources se déplient sous la réponse, un 404 retombe
 * sur l'ancien `/ask`, et la réponse se fige proprement quel que soit le sort du flux.
 *
 * Vrai composant, vrai QueryClient ; seuls HTTP (axios simulé, `fetch` remplacé) et les seuils de
 * la page sont simulés.
 */
import { TextEncoder } from 'util';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/utils/api';
import { ThemeProvider } from '@/contexts/ThemeContext';
import AIInterpretationPanel from '@/components/AIInterpretationPanel';
import { savedInterpretationKey } from '@/hooks/useSavedInterpretation';
import { AI_QUOTA_COPY } from '@/utils/plan';
import { installFakeFetch, refusal, sseResponse } from '@/test-utils/fetchDoubles';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

// The panel sits inside the reading page's selection provider: only its thresholds are read.
const PAGE_THRESHOLDS = { padj: 0.01, logfc: 1 };
let mockThresholds = PAGE_THRESHOLDS;
jest.mock('@/contexts/ComparisonSelectionContext', () => ({
  useThresholds: () => mockThresholds,
}));

const fetchMock = installFakeFetch('http://api.example.test/api/v1');

const DATASET_ID = 'ds-1';
const COMPARISON = 'KO_vs_WT';

const WRITTEN = {
  interpretation: 'Inflammation rises while the barrier falls.',
  cached: false,
  generated_at: '2026-11-26T10:00:00Z',
  model: 'gemma',
  summary: { deg_up: 1, deg_down: 1, top_pathways_count: 1, top_genes_count: 1 },
};

const GENERIC_ANSWER_ERROR = /couldn't answer your question/i;

interface Conversation {
  question: string;
  answer: string;
  created_at: string;
  sources?: Array<{ tool: string; args: Record<string, unknown> }>;
}

function serve({
  postFails = false,
  interpretation = null,
  conversations = [],
  history,
}: {
  postFails?: boolean;
  interpretation?: typeof WRITTEN | null;
  conversations?: Conversation[];
  /** The answer of `GET …/conversations`, when a test decides when it arrives. */
  history?: Promise<unknown>;
} = {}) {
  mockApi.get.mockImplementation((url: string) => {
    if (url === '/users/me') {
      return Promise.resolve({
        data: { id: 'u1', email: 'a@b.c', role: 'USER', subscription_plan: 'TEAM' },
      });
    }
    if (url === '/datasets/ai/status') {
      return Promise.resolve({ data: { available: true, current_model: 'gemma' } });
    }
    if (url.endsWith('/conversations')) return history ?? Promise.resolve({ data: { conversations } });
    if (url.endsWith('/interpretation')) return Promise.resolve({ data: interpretation });
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
  mockApi.post.mockImplementation(() =>
    postFails ? Promise.reject(new Error('503')) : Promise.resolve({ data: WRITTEN })
  );
}

function renderPanel() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const panel = (comparisonName: string) => (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AIInterpretationPanel datasetId={DATASET_ID} comparisonName={comparisonName} />
      </ThemeProvider>
    </QueryClientProvider>
  );
  const view = render(panel(COMPARISON));
  /** The same panel, the page having moved to another comparison. */
  const showComparison = (comparisonName: string) => view.rerender(panel(comparisonName));
  return { invalidate, unmount: view.unmount, showComparison };
}

const invalidatedKeys = (spy: jest.SpyInstance) =>
  spy.mock.calls.map(([filters]) => (filters as { queryKey?: readonly unknown[] })?.queryKey);

/** One SSE frame as the backend writes it: the event name, then the JSON repeating the `type`. */
function frame(type: string, payload: Record<string, unknown> = {}): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`;
}

const DONE = frame('done', { tool_count: 0, figure_count: 0 });
const findGene = (gene: string) => frame('tool_call', { tool: 'find_gene', args: { gene } });

/**
 * A stream that delivers `chunk`, then fails as a dropped connection does: `read()` rejects.
 */
function cutResponse(chunk: string): Response {
  let sent = false;
  const reader = {
    read: () => {
      if (sent) return Promise.reject(new TypeError('network error'));
      sent = true;
      return Promise.resolve({ done: false, value: new TextEncoder().encode(chunk) });
    },
    cancel: jest.fn(() => Promise.resolve()),
  };
  return { ok: true, status: 200, body: { getReader: () => reader } } as unknown as Response;
}

/** The panel with a reading loaded and the Q&A box open. */
async function openQuestionBox(
  conversations: Conversation[] = [],
  history?: Promise<unknown>
) {
  serve({ interpretation: WRITTEN, conversations, history });
  const rendered = renderPanel();
  await userEvent.click(await screen.findByRole('button', { name: 'Ask a Question' }));
  return rendered;
}

const questionInput = () => screen.getByPlaceholderText(/Ask your question/);
const sendButton = () => screen.getByRole('button', { name: 'Send question' });

async function ask(question: string) {
  await userEvent.type(questionInput(), question);
  await userEvent.click(sendButton());
}

/** The JSON body of the n-th `fetch` call. */
const sentBody = (call = 0) =>
  JSON.parse((fetchMock.mock.calls[call][1] as RequestInit).body as string) as Record<string, unknown>;

const sentSignal = (call = 0) => (fetchMock.mock.calls[call][1] as RequestInit).signal as AbortSignal;

/** Lets the promises queued by a stream settle. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A 200 answer whose frames the test sends one at a time, when it wants: until then `read()`
 * waits, as on a stream whose model is silent. `cancel()` ends it, as `end()` does.
 */
function liveStream() {
  const encoder = new TextEncoder();
  const queue: Uint8Array[] = [];
  let ended = false;
  let wake: (() => void) | undefined;
  const nudge = () => {
    const resolve = wake;
    wake = undefined;
    resolve?.();
  };
  const reader = {
    read: async (): Promise<{ done: boolean; value?: Uint8Array }> => {
      while (queue.length === 0 && !ended) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      const value = queue.shift();
      return value ? { done: false, value } : { done: true };
    },
    cancel: jest.fn(() => {
      ended = true;
      nudge();
      return Promise.resolve();
    }),
  };
  /** Lets the panel take in what the stream delivered. */
  const settle = () =>
    act(async () => {
      nudge();
      await flush();
    });
  return {
    response: { ok: true, status: 200, body: { getReader: () => reader } } as unknown as Response,
    send: (chunk: string) => {
      queue.push(encoder.encode(chunk));
      return settle();
    },
    end: () => {
      ended = true;
      return settle();
    },
  };
}

/** The scrolling box of the Q&A messages. */
const messagesBox = () => screen.getByTestId('qa-messages');

/** jsdom lays nothing out: the box's content and visible heights are what the test says. */
function layOut(box: HTMLElement, layout: { scrollHeight: number; clientHeight: number }) {
  Object.defineProperty(box, 'scrollHeight', { configurable: true, get: () => layout.scrollHeight });
  Object.defineProperty(box, 'clientHeight', { configurable: true, get: () => layout.clientHeight });
}

/** The reader scrolls the box to `top`. */
function scrollBoxTo(box: HTMLElement, top: number) {
  box.scrollTop = top;
  fireEvent.scroll(box);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockThresholds = PAGE_THRESHOLDS;
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('AIInterpretationPanel — the saved reading the page reads', () => {
  it('invalidates the saved interpretation once a generation succeeded', async () => {
    serve();
    const { invalidate } = renderPanel();

    await userEvent.click(await screen.findByRole('button', { name: 'Generate Interpretation' }));

    await waitFor(() => expect(screen.getByText(WRITTEN.interpretation)).toBeInTheDocument());
    expect(invalidatedKeys(invalidate)).toContainEqual(savedInterpretationKey(DATASET_ID, COMPARISON));
  });

  it('does not invalidate it when the generation failed, nor before the click', async () => {
    serve({ postFails: true });
    const { invalidate } = renderPanel();

    const generate = await screen.findByRole('button', { name: 'Generate Interpretation' });
    expect(invalidatedKeys(invalidate)).not.toContainEqual(
      savedInterpretationKey(DATASET_ID, COMPARISON)
    );

    await userEvent.click(generate);
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Generate Interpretation' })).toBeInTheDocument()
    );
    expect(invalidatedKeys(invalidate)).not.toContainEqual(
      savedInterpretationKey(DATASET_ID, COMPARISON)
    );
  });
});

describe('AIInterpretationPanel — the question box asks the reading agent', () => {
  it('shows the grounded text, not the raw tokens', async () => {
    const { invalidate } = await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('token', { text: 'Hello ' }),
        frame('token', { text: 'STAT1 world' }),
        frame('grounded', { text: 'Hello world', sentences_removed: 1 }),
        DONE,
      ])
    );

    await ask('Which genes go up?');

    expect(await screen.findByText('Hello world')).toBeInTheDocument();
    expect(screen.queryByText(/STAT1/)).not.toBeInTheDocument();
    expect(screen.queryByText('(incomplete)')).not.toBeInTheDocument();
    // The answer used one AI request: the counters are refreshed.
    await waitFor(() => expect(invalidatedKeys(invalidate)).toContainEqual(['userProfile']));
    // Nothing went through the plain route.
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('sends the page thresholds and the question language', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(sseResponse([frame('token', { text: 'Oui.' }), DONE]));

    await ask('Quels gènes montent dans cette comparaison ?');

    await screen.findByText('Oui.');
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `http://api.example.test/api/v1/datasets/${DATASET_ID}/comparisons/${COMPARISON}/ask/stream`
    );
    expect(sentBody()).toEqual({
      question: 'Quels gènes montent dans cette comparaison ?',
      thresholds: { padj: 0.01, logfc: 1 },
      language: 'fr',
    });
  });

  it('lists the sources under the answer', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        findGene('FKBP5'),
        // The same lookup twice is one source.
        findGene('FKBP5'),
        frame('token', { text: 'It rises in every comparison.' }),
        DONE,
      ])
    );

    await ask('Where does FKBP5 move?');

    const toggle = await screen.findByRole('button', { name: 'Sources (1)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const list = document.getElementById(toggle.getAttribute('aria-controls') as string);
    expect(list).not.toBeNull();
    expect(list).not.toBeVisible();

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(list).toBeVisible();
    expect(within(list as HTMLElement).getByText(/FKBP5/)).toBeVisible();
  });

  it('puts the full name of a long source in its title', async () => {
    await openQuestionBox();
    const longName = `GENE_${'X'.repeat(60)}`;
    fetchMock.mockResolvedValueOnce(
      sseResponse([findGene(longName), frame('token', { text: 'Not found.' }), DONE])
    );

    await ask('Is this gene there?');

    await userEvent.click(await screen.findByRole('button', { name: 'Sources (1)' }));
    const item = screen.getByText(/^Gene GENE_X+…$/);
    expect(item.closest('[title]')).toHaveAttribute('title', `Gene ${longName}`);
  });

  it('appends fallback tokens after an error', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('token', { text: 'Draft' }),
        frame('error', { message: 'The assistant could not complete the request.', recoverable: false }),
        frame('grounded', { text: 'No answer.', sentences_removed: 1 }),
        frame('token', { text: 'Short.' }),
        DONE,
      ])
    );

    await ask('Why?');

    const answer = await screen.findByText(/No answer\./);
    expect(answer).toHaveTextContent('No answer.Short.');
    expect(screen.queryByText(/Draft/)).not.toBeInTheDocument();
  });

  it('falls back to /ask on 404', async () => {
    const { invalidate } = await openQuestionBox();
    fetchMock.mockResolvedValueOnce(refusal(404, '{"detail":"Comparison not found"}'));
    mockApi.post.mockResolvedValueOnce({ data: { answer: 'A plain answer.' } });

    await ask('Which genes go up?');

    expect(await screen.findByText('A plain answer.')).toBeInTheDocument();
    expect(mockApi.post).toHaveBeenCalledWith(
      `/datasets/${DATASET_ID}/comparisons/${COMPARISON}/ask`,
      { question: 'Which genes go up?', context: WRITTEN.interpretation }
    );
    expect(screen.getByText('No sources')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sources/ })).not.toBeInTheDocument();
    await waitFor(() => expect(invalidatedKeys(invalidate)).toContainEqual(['userProfile']));
  });

  it('shows the AI quota message on 429', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      refusal(429, JSON.stringify({ detail: { error: 'ai_quota_exhausted', limit: 20, used: 20 } }))
    );

    await ask('Which genes go up?');

    expect(await screen.findByText(new RegExp(AI_QUOTA_COPY.title))).toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(screen.queryByText('No sources')).not.toBeInTheDocument();
  });

  it('shows the generic copy, never a gateway page or a server text', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(refusal(502, 'Bad Gateway'));

    await ask('Which genes go up?');

    expect(await screen.findByText(GENERIC_ANSWER_ERROR)).toBeInTheDocument();
    expect(screen.queryByText(/Bad Gateway/)).not.toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());

    fetchMock.mockResolvedValueOnce(refusal(500, 'Internal Server Error'));
    await ask('And now?');

    await waitFor(() => expect(screen.getAllByText(GENERIC_ANSWER_ERROR)).toHaveLength(2));
    expect(screen.queryByText(/Internal Server Error/)).not.toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it("shows the API's own message for a refused question", async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(refusal(400, '{"detail":"Question too long"}'));

    await ask('Which genes go up?');

    expect(await screen.findByText('Question too long')).toBeInTheDocument();
  });

  it('shows the plan message on 403', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(refusal(403, '{"detail":"AI requires a paid plan"}'));

    await ask('Which genes go up?');

    expect(await screen.findByText(/AI interpretation requires a/)).toBeInTheDocument();
  });

  it('history shows sources when present', async () => {
    await openQuestionBox([
      {
        question: 'Where is FKBP5?',
        answer: 'Up in two comparisons.',
        created_at: '2026-12-01T10:00:00Z',
        sources: [{ tool: 'find_gene', args: { gene: 'FKBP5' } }],
      },
      {
        question: 'And the barrier?',
        answer: 'Down.',
        created_at: '2026-12-01T10:05:00Z',
        sources: [],
      },
      // An answer stored before sources existed.
      { question: 'Old one?', answer: 'Old answer.', created_at: '2026-11-01T10:00:00Z' },
    ]);

    expect(await screen.findByText('Up in two comparisons.')).toBeInTheDocument();
    expect(screen.getByText('Old answer.')).toBeInTheDocument();
    const toggles = screen.getAllByRole('button', { name: /^Sources/ });
    expect(toggles).toHaveLength(1);
    expect(toggles[0]).toHaveAccessibleName('Sources (1)');
  });

  it('keeps a question asked before the history arrived', async () => {
    let releaseHistory: (value: unknown) => void = () => {};
    const history = new Promise((resolve) => {
      releaseHistory = resolve;
    });
    await openQuestionBox([], history);
    fetchMock.mockResolvedValueOnce(sseResponse([frame('token', { text: 'Fresh answer.' }), DONE]));

    await ask('A new question?');
    await screen.findByText('Fresh answer.');

    releaseHistory({
      data: {
        conversations: [
          {
            question: 'An old question?',
            answer: 'An old answer.',
            created_at: '2026-12-01T10:00:00Z',
            sources: [],
          },
        ],
      },
    });

    const old = await screen.findByText('An old answer.');
    const fresh = screen.getByText('Fresh answer.');
    expect(screen.getByText('A new question?')).toBeInTheDocument();
    // The history first, then what was asked here.
    expect(old.compareDocumentPosition(fresh) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('freezes the answer when the stream ends without done', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([findGene('FKBP5'), frame('token', { text: 'Partial answer' })])
    );

    await ask('Where does FKBP5 move?');

    expect(await screen.findByText('Partial answer')).toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeNull();
    // Cut before it was checked: the reader is told.
    expect(screen.getByText('(incomplete)')).toBeInTheDocument();

    // A stream that ends before any text: an error, never an empty bubble.
    fetchMock.mockResolvedValueOnce(sseResponse([]));
    await ask('And now?');

    expect(await screen.findByText(GENERIC_ANSWER_ERROR)).toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(document.querySelector('.animate-spin')).toBeNull();
    // An error is not an answer cut short.
    expect(screen.getAllByText('(incomplete)')).toHaveLength(1);
  });

  it('does not mark a checked answer incomplete when only done is missing', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('token', { text: 'Draft' }),
        frame('grounded', { text: 'Checked answer.', sentences_removed: 0 }),
      ])
    );

    await ask('Which genes go up?');

    expect(await screen.findByText('Checked answer.')).toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(screen.queryByText('(incomplete)')).not.toBeInTheDocument();
  });

  it('keeps the text of an answer cut by a dropped connection, marked incomplete', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(cutResponse(frame('token', { text: 'Half an answer' })));

    await ask('Which genes go up?');

    expect(await screen.findByText('Half an answer')).toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(screen.getByText('(incomplete)')).toBeInTheDocument();
    expect(screen.queryByText(GENERIC_ANSWER_ERROR)).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeNull();
  });

  it('disables the input while an answer streams', async () => {
    const { unmount } = await openQuestionBox();
    const response = sseResponse([findGene('FKBP5')], { open: true });
    fetchMock.mockResolvedValueOnce(response);

    await ask('Where does FKBP5 move?');

    expect(await screen.findByText('Looking up FKBP5 across the project…')).toBeInTheDocument();
    expect(questionInput()).toBeDisabled();
    expect(sendButton()).toBeDisabled();

    // A second question cannot leave while the first is answered.
    await userEvent.click(sendButton());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    unmount();
    (response.body as ReadableStream<Uint8Array>).getReader().cancel();
    await flush();
  });

  it('aborts on unmount', async () => {
    const { unmount, invalidate } = await openQuestionBox();
    const response = sseResponse([frame('token', { text: 'Half an ans' })], { open: true });
    fetchMock.mockResolvedValueOnce(response);

    await ask('Which genes go up?');
    await screen.findByText('Half an ans');
    expect(sentSignal().aborted).toBe(false);
    const invalidationsBefore = invalidate.mock.calls.length;

    unmount();

    expect(sentSignal().aborted).toBe(true);
    // The stream ends after the abort: nothing is written into the unmounted panel.
    (response.body as ReadableStream<Uint8Array>).getReader().cancel();
    await flush();
    expect(console.error).not.toHaveBeenCalled();
    expect(invalidate.mock.calls.length).toBe(invalidationsBefore);
  });
});

describe('AIInterpretationPanel — what the agent did, as it went', () => {
  it('lists no failed lookup among the sources', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        frame('status', { phase: 'thinking' }),
        frame('status', { phase: 'calling_tool' }),
        frame('tool_call', { tool: 'no_such_tool', args: {} }),
        frame('error', { message: "Unknown tool 'no_such_tool'.", recoverable: true }),
        frame('status', { phase: 'thinking' }),
        frame('status', { phase: 'generating' }),
        frame('token', { text: 'Nothing to look up.' }),
        DONE,
      ])
    );

    await ask('Which genes go up?');

    expect(await screen.findByText('Nothing to look up.')).toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(screen.queryByRole('button', { name: /^Sources/ })).not.toBeInTheDocument();
  });

  it('keeps the lookups that worked next to one that failed', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        findGene('FKBP5'),
        frame('status', { phase: 'calling_tool' }),
        findGene('NR3C1'),
        frame('error', { message: "Tool 'find_gene' failed.", recoverable: true }),
        frame('status', { phase: 'thinking' }),
        frame('token', { text: 'FKBP5 rises.' }),
        DONE,
      ])
    );

    await ask('Where do FKBP5 and NR3C1 move?');

    const toggle = await screen.findByRole('button', { name: 'Sources (1)' });
    await userEvent.click(toggle);
    const list = document.getElementById(toggle.getAttribute('aria-controls') as string) as HTMLElement;
    expect(within(list).getByText(/FKBP5/)).toBeVisible();
    expect(within(list).queryByText(/NR3C1/)).not.toBeInTheDocument();
  });

  it('says it is thinking again once a lookup returned, or failed', async () => {
    const { unmount } = await openQuestionBox();
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    await ask('Where does FKBP5 move?');
    await stream.send(findGene('FKBP5'));
    expect(screen.getByText('Looking up FKBP5 across the project…')).toBeInTheDocument();

    // The lookup returned: the model is asked again.
    await stream.send(frame('status', { phase: 'thinking' }));
    expect(screen.getByText('Thinking…')).toBeInTheDocument();
    expect(screen.queryByText(/Looking up FKBP5/)).not.toBeInTheDocument();

    await stream.send(findGene('NR3C1'));
    expect(screen.getByText('Looking up NR3C1 across the project…')).toBeInTheDocument();
    await stream.send(frame('error', { message: "Tool 'find_gene' failed.", recoverable: true }));
    expect(screen.getByText('Thinking…')).toBeInTheDocument();
    expect(screen.queryByText(/Looking up NR3C1/)).not.toBeInTheDocument();

    unmount();
    await stream.end();
  });

  it('treats the placeholder of an empty answer as no answer', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        findGene('FKBP5'),
        frame('status', { phase: 'generating' }),
        frame('token', { text: '(no response generated)' }),
        DONE,
      ])
    );

    await ask('Where does FKBP5 move?');

    expect(await screen.findByText(GENERIC_ANSWER_ERROR)).toBeInTheDocument();
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(screen.queryByText('(no response generated)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sources/ })).not.toBeInTheDocument();
  });
});

describe('AIInterpretationPanel — what the question box sends', () => {
  it('keeps the thresholds it sends within what the API accepts', async () => {
    // A hand-edited `?lfc=12`: the page keeps it, the agent's route caps log2FC at 10.
    mockThresholds = { padj: 1.5, logfc: 12 };
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(sseResponse([frame('token', { text: 'Fine.' }), DONE]));

    await ask('Which genes go up?');

    await screen.findByText('Fine.');
    expect(sentBody().thresholds).toEqual({ padj: 1, logfc: 10 });
  });

  it('caps the question at the length the API accepts', async () => {
    await openQuestionBox();
    expect(questionInput()).toHaveAttribute('maxlength', '2000');
  });

  it('says a question refused as invalid (422) is too long or invalid', async () => {
    await openQuestionBox();
    fetchMock.mockResolvedValueOnce(
      refusal(
        422,
        JSON.stringify({
          detail: [
            {
              type: 'string_too_long',
              loc: ['body', 'question'],
              msg: 'String should have at most 2000 characters',
            },
          ],
        })
      )
    );

    await ask('Which genes go up?');

    expect(await screen.findByText('Your question is too long or invalid.')).toBeInTheDocument();
    expect(screen.queryByText(GENERIC_ANSWER_ERROR)).not.toBeInTheDocument();
  });
});

describe('AIInterpretationPanel — a slow answer, a stopped one', () => {
  const COLD_START = /Starting the AI service/;

  it('says the AI service is starting when nothing comes after thinking', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    const { unmount } = await openQuestionBox();
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    await ask('Which genes go up?');
    await stream.send(frame('status', { phase: 'thinking' }));
    expect(screen.getByText('Thinking…')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(15_000));
    expect(screen.queryByText(COLD_START)).not.toBeInTheDocument();
    act(() => jest.advanceTimersByTime(6_000));
    expect(screen.getByText(COLD_START)).toBeInTheDocument();

    // The service answered: the line moves on.
    await stream.send(findGene('FKBP5'));
    expect(screen.getByText('Looking up FKBP5 across the project…')).toBeInTheDocument();
    expect(screen.queryByText(COLD_START)).not.toBeInTheDocument();

    unmount();
    await stream.end();
  });

  it('does not say so once the answer is under way', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    const { unmount } = await openQuestionBox();
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    await ask('Where does FKBP5 move?');
    await stream.send(frame('status', { phase: 'thinking' }));
    await stream.send(findGene('FKBP5'));
    await stream.send(frame('status', { phase: 'thinking' }));

    act(() => jest.advanceTimersByTime(60_000));
    expect(screen.getByText('Thinking…')).toBeInTheDocument();
    expect(screen.queryByText(COLD_START)).not.toBeInTheDocument();

    unmount();
    await stream.end();
  });

  it('stops an answer on request, keeping what it showed', async () => {
    const { invalidate } = await openQuestionBox();
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    await ask('Which genes go up?');
    await stream.send(frame('token', { text: 'Half an ans' }));

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));

    expect(sentSignal().aborted).toBe(true);
    expect(screen.getByText('Half an ans')).toBeInTheDocument();
    expect(screen.getByText('(incomplete)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeNull();
    expect(questionInput()).toBeEnabled();

    // What the stream still delivers goes nowhere, and an abandoned answer counts nothing.
    await stream.send(frame('token', { text: 'swer, late' }));
    await stream.end();
    expect(screen.queryByText(/late/)).not.toBeInTheDocument();
    expect(invalidatedKeys(invalidate)).not.toContainEqual(['userProfile']);
  });

  it('says an answer stopped before any text was stopped', async () => {
    await openQuestionBox();
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    await ask('Which genes go up?');
    await stream.send(frame('status', { phase: 'thinking' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));

    expect(screen.getByText('Stopped.')).toBeInTheDocument();
    expect(screen.queryByText(GENERIC_ANSWER_ERROR)).not.toBeInTheDocument();
    expect(screen.queryByText('(incomplete)')).not.toBeInTheDocument();
    expect(questionInput()).toBeEnabled();
    await stream.end();
  });

  it('abandons the answer when the page moves to another comparison', async () => {
    const { showComparison, invalidate } = await openQuestionBox();
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    await ask('Which genes go up?');
    await stream.send(frame('token', { text: 'Half an ans' }));
    expect(questionInput()).toBeDisabled();

    showComparison('Other_vs_WT');

    expect(sentSignal().aborted).toBe(true);
    await waitFor(() => expect(questionInput()).toBeEnabled());
    expect(document.querySelector('.animate-spin')).toBeNull();
    await stream.end();
    expect(invalidatedKeys(invalidate)).not.toContainEqual(['userProfile']);
  });
});

describe('AIInterpretationPanel — the Q&A box keeps the answer in view', () => {
  it('opens on the latest messages', async () => {
    jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(900);

    await openQuestionBox([
      { question: 'Where is FKBP5?', answer: 'Up in two comparisons.', created_at: '2026-12-01T10:00:00Z' },
    ]);

    await screen.findByText('Up in two comparisons.');
    expect(messagesBox().scrollTop).toBe(900);
  });

  it('follows the answer as it arrives, unless the reader scrolled up', async () => {
    const { unmount } = await openQuestionBox();
    const box = messagesBox();
    const layout = { scrollHeight: 1000, clientHeight: 300 };
    layOut(box, layout);
    const stream = liveStream();
    fetchMock.mockResolvedValueOnce(stream.response);

    // Asking brings the bottom of the box into view: the question, and the answer to come.
    await ask('Which genes go up?');
    expect(box.scrollTop).toBe(1000);

    layout.scrollHeight = 1200;
    await stream.send(frame('token', { text: 'First part. ' }));
    expect(box.scrollTop).toBe(1200);

    // The reader scrolls up, to the history: what arrives no longer pulls them down.
    scrollBoxTo(box, 100);
    layout.scrollHeight = 1400;
    await stream.send(frame('token', { text: 'Second part. ' }));
    expect(box.scrollTop).toBe(100);

    // Back at the bottom, the box follows again.
    scrollBoxTo(box, 1400 - 300);
    layout.scrollHeight = 1600;
    await stream.send(frame('token', { text: 'Third part.' }));
    expect(box.scrollTop).toBe(1600);

    unmount();
    await stream.end();
  });
});
