/**
 * Phyto & positioning tab: its states, the two decisions, the claim selectors, the table
 * filters and the two figures. The real hooks run on a mocked HTTP client; Plotly is a stub
 * that records the traces and layout it receives (there is no WebGL in jsdom).
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/utils/api';
import { ThemeProvider } from '@/contexts/ThemeContext';
import PhytoPanel, {
  COMPUTING_TEXT,
  FIGURE_A_CAPTION,
  MAPS_NOTE,
  NOT_CONFIGURED_TEXT,
} from '@/components/cosmomics/phyto/PhytoPanel';
import type { PhytoClaimsMap, PhytoConfigured, PhytoResultSummary } from '@/types/phyto';
import fixture from '../../../fixtures/phyto/phytoAddon.json';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));
jest.mock('@/hooks/useIsDemoAccount', () => ({ useIsDemoAccount: () => false }));

interface StubTrace {
  name?: string;
  mode?: string;
  x?: number[];
  y?: number[];
  text?: string[];
  marker?: { color?: unknown; size?: number; symbol?: string };
}
interface StubProps {
  data: StubTrace[];
  layout: { xaxis?: { title?: { text?: string } }; yaxis?: { title?: { text?: string } }; shapes?: unknown[] };
  onClick?: (event: { points: { curveNumber: number; pointNumber: number }[] }) => void;
}

const recordProps = jest.fn<void, [StubProps]>();

jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: () => {
    const Stub = (props: StubProps) => {
      recordProps(props);
      const xTitle = props.layout.xaxis?.title?.text ?? '';
      return (
        <div data-testid="plot-stub" data-xtitle={xTitle}>
          {props.data.map((trace, curveNumber) =>
            (trace.x ?? []).map((_, pointNumber) => (
              <button
                key={`${curveNumber}-${pointNumber}`}
                type="button"
                onClick={() => props.onClick?.({ points: [{ curveNumber, pointNumber }] })}
              >
                {`${xTitle}:pt-${curveNumber}-${pointNumber}`}
              </button>
            )),
          )}
        </div>
      );
    };
    Stub.displayName = 'PlotStub';
    return Stub;
  },
}));

const get = api.get as jest.Mock;
const post = api.post as jest.Mock;
const put = api.put as jest.Mock;

const BASE = '/datasets/ds-1/comparisons/Active_vs_control/phyto-addon';
const STATE = fixture.state as unknown as PhytoConfigured;
const SHOWN = STATE.shown as PhytoResultSummary;

/** Last props the stub received for the plot whose x-axis has this title. */
function lastPlot(xTitle: string | RegExp): StubProps {
  const calls = recordProps.mock.calls.map((c) => c[0]);
  const match = calls.filter((p) => {
    const t = p.layout.xaxis?.title?.text ?? '';
    return typeof xTitle === 'string' ? t === xTitle : xTitle.test(t);
  });
  if (!match.length) throw new Error(`no plot titled ${xTitle}`);
  return match[match.length - 1];
}

function withState(overrides: Partial<PhytoConfigured>, contrast: Partial<PhytoConfigured['contrast']> = {}) {
  return { ...STATE, ...overrides, contrast: { ...STATE.contrast, ...contrast } };
}

/** Route GETs: the state, the two figure endpoints, and any extra URL given. */
function serve(state: unknown, extra: Record<string, unknown> = {}) {
  get.mockImplementation((url: string) => {
    if (url === BASE) return Promise.resolve({ data: typeof state === 'function' ? state() : state });
    if (url in extra) {
      const value = extra[url];
      return Promise.resolve({ data: typeof value === 'function' ? value() : value });
    }
    if (url === SHOWN.proximity_url) return Promise.resolve({ data: fixture.proximity });
    if (url === SHOWN.claims_map_url) return Promise.resolve({ data: fixture.claimsMap });
    return Promise.reject({ response: { status: 404, data: { detail: `unexpected ${url}` } } });
  });
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <PhytoPanel datasetId="ds-1" comparisonName="Active_vs_control" />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

beforeAll(() => {
  // jsdom has no matchMedia, and ThemeProvider reads it.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  put.mockReset();
  recordProps.mockClear();
});

describe('PhytoPanel states', () => {
  it('says calmly when no phyto add-on has been delivered', async () => {
    serve({ configured: false, data_installed: true });
    renderPanel();
    expect(await screen.findByText(NOT_CONFIGURED_TEXT)).toBeInTheDocument();
    expect(screen.queryByTestId('plot-stub')).toBeNull();
  });

  it('shows the lock on a 403', async () => {
    get.mockRejectedValue({ response: { status: 403, data: { detail: 'Add-on required' } } });
    renderPanel();
    expect(await screen.findByText('CosmOmics is an add-on')).toBeInTheDocument();
  });

  it('says the reference data is not installed on a 503', async () => {
    get.mockRejectedValue({ response: { status: 503, data: { detail: 'Not installed' } } });
    renderPanel();
    expect(await screen.findByText('Reference data not installed')).toBeInTheDocument();
  });

  it('draws both maps with their caption and permanent note, and lists what still blocks the export', async () => {
    serve(STATE);
    renderPanel();
    expect(await screen.findByText(MAPS_NOTE)).toBeInTheDocument();
    expect(screen.getByText(FIGURE_A_CAPTION)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Closest natural actives' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Before the OmicSkin dossier can be exported' })).toBeInTheDocument();
    expect(screen.getByText('no finished result')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId('plot-stub')).toHaveLength(2));
    // Traceability footer.
    expect(screen.getByText(/Referential ref-1.0 · signature database sig-2.0/)).toBeInTheDocument();
    expect(screen.getByText(/Query genes: 100 up, 70 down/)).toBeInTheDocument();
    expect(screen.getByText(/Reference set A: CC BY 4.0/)).toBeInTheDocument();
  });

  it('sets a comparison without delivery up by itself, with nothing to validate', async () => {
    serve({ configured: false, data_installed: true, can_start: true } as unknown as PhytoConfigured);
    const selfServed = withState(
      { export_blockers: [] },
      { source: 'genolens', organisms: [], organisms_validated: false },
    );
    post.mockResolvedValue({ data: selfServed });
    renderPanel();
    await waitFor(() => expect(post).toHaveBeenCalledWith(BASE, {}));
    expect(await screen.findByRole('heading', { name: 'Closest natural actives' })).toBeInTheDocument();
    expect(screen.queryByText(/Before the OmicSkin dossier/)).not.toBeInTheDocument();
  });

  it('keeps the shown result under a computing overlay while a result is running', async () => {
    const current = { ...SHOWN, id: 'r2', status: 'running', status_url: `${BASE}/results/r2` };
    serve(withState({ current: current as PhytoResultSummary }), { [`${BASE}/results/r2`]: current });
    renderPanel();
    expect((await screen.findAllByText(COMPUTING_TEXT)).length).toBeGreaterThan(0);
    expect(screen.getByText(MAPS_NOTE)).toBeInTheDocument();
  });

  it('shows the error of a failed computation and retries it', async () => {
    const current = { ...SHOWN, id: 'r3', status: 'failed', error: 'Worker crashed' };
    serve(withState({ current: current as PhytoResultSummary }));
    post.mockResolvedValue({ data: STATE });
    renderPanel();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Worker crashed');
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(BASE, {
        organisms: ['Testus plantus'],
        claim_x: 'Firming',
        claim_y: 'Hydration',
        n_top: 150,
      }),
    );
  });
});

describe('Figure B claim selectors', () => {
  it('POSTs the new claims, organisms unchanged, and forbids the same claim on both axes', async () => {
    serve(STATE);
    post.mockResolvedValue({ data: STATE });
    renderPanel();
    const x = (await screen.findByLabelText('Horizontal claim')) as HTMLSelectElement;
    const y = screen.getByLabelText('Vertical claim') as HTMLSelectElement;
    expect(x.value).toBe('Firming');
    expect(y.value).toBe('Hydration');
    expect(within(x).getAllByRole('option')).toHaveLength(13);
    expect((within(x).getByRole('option', { name: 'Hydration' }) as HTMLOptionElement).disabled).toBe(true);
    expect((within(y).getByRole('option', { name: 'Firming' }) as HTMLOptionElement).disabled).toBe(true);

    fireEvent.change(x, { target: { value: 'Hydration' } });
    expect(post).not.toHaveBeenCalled();

    fireEvent.change(x, { target: { value: 'Soothing' } });
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(BASE, {
        organisms: ['Testus plantus'],
        claim_x: 'Soothing',
        claim_y: 'Hydration',
        n_top: 150,
      }),
    );
  });

  it('redraws Figure B when Soothing × Anti-oxidant is computed', async () => {
    // Step 1: Soothing × Hydration was cached (200, done). Step 2: Soothing × Anti-oxidant is
    // computed by the worker (202), polled, then shown.
    const r1b: PhytoResultSummary = {
      ...SHOWN,
      id: 'r1b',
      params: { ...SHOWN.params, claim_x: 'Soothing', claim_y: 'Hydration' },
      status_url: `${BASE}/results/r1b`,
      claims_map_url: `${BASE}/results/r1b/claims-map`,
    };
    const r2Status = `${BASE}/results/r2`;
    const r2Map = `${BASE}/results/r2/claims-map`;
    const r2: PhytoResultSummary = {
      ...SHOWN,
      id: 'r2',
      params: { ...SHOWN.params, claim_x: 'Soothing', claim_y: 'Anti-oxidant' },
      status_url: r2Status,
      claims_map_url: r2Map,
    };
    const step1 = withState({ current: r1b, shown: r1b });
    const step2 = withState({ current: { ...r2, status: 'running' }, shown: r1b });
    const done = withState({ current: r2, shown: r2 });
    const map = fixture.claimsMap as unknown as PhytoClaimsMap;
    const newMap: PhytoClaimsMap = { ...map, claims: ['Soothing', 'Anti-oxidant'], client_position: [-0.2, 0.7] };

    let stage = 0;
    serve(() => [STATE, step1, done][stage], {
      [r1b.claims_map_url as string]: { ...map, claims: ['Soothing', 'Hydration'] },
      [r2Status]: () => r2,
      [r2Map]: newMap,
    });
    post.mockImplementation((_url: string, body: { claim_y: string }) => {
      stage = body.claim_y === 'Anti-oxidant' ? 2 : 1;
      return Promise.resolve({ data: stage === 2 ? step2 : step1 });
    });
    renderPanel();
    await waitFor(() => expect(lastPlot(/^Firming claim score/)).toBeTruthy());
    expect(lastPlot(/^Firming claim score/).layout.yaxis?.title?.text).toBe(
      'Hydration claim score (against ← → supports)',
    );

    fireEvent.change(screen.getByLabelText('Horizontal claim'), { target: { value: 'Soothing' } });
    await waitFor(() => expect(lastPlot('Soothing claim score (against ← → supports)')).toBeTruthy());
    await waitFor(() => expect(screen.getByLabelText('Vertical claim')).not.toBeDisabled());
    fireEvent.change(screen.getByLabelText('Vertical claim'), { target: { value: 'Anti-oxidant' } });
    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith(BASE, {
        organisms: ['Testus plantus'],
        claim_x: 'Soothing',
        claim_y: 'Anti-oxidant',
        n_top: 150,
      }),
    );

    await waitFor(
      () =>
        expect(lastPlot('Soothing claim score (against ← → supports)').layout.yaxis?.title?.text).toBe(
          'Anti-oxidant claim score (against ← → supports)',
        ),
      { timeout: 4000 },
    );
    const plot = lastPlot('Soothing claim score (against ← → supports)');
    const star = plot.data.find((t) => t.marker?.symbol === 'star');
    expect(star?.x).toEqual([-0.2]);
    expect(star?.y).toEqual([0.7]);
    expect(star?.text).toEqual(['Active']);
    expect(get).toHaveBeenCalledWith(r2Status);
    expect(get).toHaveBeenCalledWith(r2Map);
  });
});

describe('Figure A', () => {
  const X_TITLE = 'Proximity rank · 1 = closest, 5 = most opposed';

  it('places every reference by proximity rank and by the genes behind the match', async () => {
    serve(STATE);
    renderPanel();
    await waitFor(() => expect(lastPlot(X_TITLE)).toBeTruthy());
    const plot = lastPlot(X_TITLE);
    expect(plot.data.map((t) => t.name)).toEqual([
      'Not significant (2)',
      'OmicSkin natural active (1)',
      'Biological stimulus (1)',
      'Drug / synthetic compound (1)',
    ]);
    expect(plot.data.map((t) => t.marker?.color)).toEqual(['#D5DCE3', '#2E6F6B', '#C2410C', '#7C8CA3']);
    expect(plot.layout.yaxis?.title?.text).toBe('Genes behind the match');
    // Ranked by score: A 0.61, X 0.55, Drug far 0.05, Natural weak −0.1, Stimulus B −0.41.
    expect(plot.data[1].x?.[0]).toBe(1);
    expect(plot.data[1].y?.[0]).toBe(14);
    expect(plot.data[2].x?.[0]).toBe(5);
    expect(plot.data[1].text?.[0]).toContain('rank 1 of 5 · score 0.61 · q 3e-16');
    expect(plot.data[1].text?.[0]).toContain('G1, G2, G3, G4, G5, G6, G7, G8, G9, G10, G11, G12 +2 more');
  });

  it('rings and names the references the search finds', async () => {
    serve(STATE);
    renderPanel();
    await waitFor(() => expect(lastPlot(X_TITLE)).toBeTruthy());
    await userEvent.setup().type(screen.getByLabelText('Find an active by name on the map'), 'natural');
    await waitFor(() => expect(lastPlot(X_TITLE).data).toHaveLength(5));
    const ring = lastPlot(X_TITLE).data[4];
    expect(ring.name).toBe('Search (2)');
    expect(ring.x).toEqual([1, 4]);
    // Two close ranks would stack their labels, so the names go to the status line instead.
    expect(ring.mode).toBe('markers');
    expect(
      screen.getByText('2 match: Natural active A (rank 1), Natural weak (rank 4)'),
    ).toBeInTheDocument();
  });

  it('opens the card of the active clicked on the map', async () => {
    serve(STATE, {
      [`${SHOWN.status_url}/actives`]: {
        reference: {
          reference: 'Natural active A',
          class: 'OmicSkin natural active',
          source: 'Set A',
          species: 'Homo sapiens',
          score: 0.6123,
          q: 3.2e-16,
          n_genes_driving: 14,
          omicskin_active: true,
          genes: ['G1', 'G2'],
          n_genes: 14,
        },
        compound: null,
        claims: [],
      },
    });
    renderPanel();
    await waitFor(() => expect(lastPlot(X_TITLE)).toBeTruthy());
    fireEvent.click(screen.getByText(`${X_TITLE}:pt-1-0`));
    const dialog = await screen.findByRole('dialog', { name: 'Natural active A' });
    expect(get).toHaveBeenCalledWith(`${SHOWN.status_url}/actives`, {
      params: { reference: 'Natural active A' },
    });
    await within(dialog).findByText('In your data');
    expect(dialog).toHaveTextContent('G1 G2');
  });
});

describe('Regulatory and downloads', () => {
  it('hides the regulatory block when it has neither organism nor constituent', async () => {
    const bare = JSON.parse(JSON.stringify(SHOWN));
    bare.payload.section_regulatory = { organisms: [], constituents: [], regulation: 'EU 1223/2009' };
    serve(withState({ shown: bare as PhytoResultSummary }));
    renderPanel();
    expect(await screen.findByRole('heading', { name: 'Closest natural actives' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Regulatory' })).toBeNull();
  });

  it('shows it on constituents alone, with no organism of its own', async () => {
    const noOrg = JSON.parse(JSON.stringify(SHOWN));
    noOrg.payload.section_regulatory.organisms = [];
    serve(withState({ shown: noOrg as PhytoResultSummary }));
    renderPanel();
    const box = await screen.findByRole('region', { name: 'Regulatory' });
    expect(box).toHaveTextContent('No organism.');
    expect(box).toHaveTextContent('Compound alpha — Annex III, entry 0');
  });

  /** An analysis with no organism: the list is the matched actives, and must not read as the INCI. */
  function fromMatchedActives(overrides: Record<string, unknown> = {}) {
    const result = JSON.parse(JSON.stringify(SHOWN));
    result.payload.section_regulatory = {
      organisms: [],
      constituents: [
        { compound: 'Compound alpha', cosing: 'Annex III, entry 0', reference: 'alpha', direction: 'reverses' },
        { compound: 'Compound gamma', cosing: 'Annex IV, entry 7', reference: 'Gamma', direction: 'resembles' },
      ],
      constituents_source: 'matched_actives',
      constituents_considered: 47,
      regulation: 'Synthetic regulation statement.',
      ...overrides,
    };
    return result as PhytoResultSummary;
  }

  it('says when the list is the matched actives rather than the ingredient composition', async () => {
    serve(withState({ shown: fromMatchedActives() }));
    renderPanel();
    const box = await screen.findByRole('region', { name: 'Regulatory' });
    expect(box).toHaveTextContent('Matched natural actives in CosIng');
    expect(box).toHaveTextContent("this is not the ingredient's composition");
    expect(box).toHaveTextContent('Compound alpha — your signature reverses it — Annex III, entry 0');
    expect(box).toHaveTextContent('Compound gamma — your signature resembles it — Annex IV, entry 7');
    expect(box).toHaveTextContent('An annex here restricts that reference active, not this ingredient.');
    // nothing of the INCI reading is left on screen
    expect(box).not.toHaveTextContent('Constituents');
    expect(box).not.toHaveTextContent('No organism.');
  });

  it('keeps the INCI reading for an analysis that declares organisms', async () => {
    serve(STATE);
    renderPanel();
    const box = await screen.findByRole('region', { name: 'Regulatory' });
    expect(box).toHaveTextContent('Constituents');
    expect(box).toHaveTextContent('Compound alpha — Annex III, entry 0');
    expect(box).not.toHaveTextContent('your signature');
    expect(box).not.toHaveTextContent('Matched natural actives');
  });

  it('still shows the block when no matched active is cited, saying how many were looked at', async () => {
    serve(withState({ shown: fromMatchedActives({ constituents: [] }) }));
    renderPanel();
    const box = await screen.findByRole('region', { name: 'Regulatory' });
    expect(box).toHaveTextContent('None of the 47 matched actives is cited in an annex.');
  });

  it('hides the block when nothing was matched either', async () => {
    serve(withState({ shown: fromMatchedActives({ constituents: [], constituents_considered: 0 }) }));
    renderPanel();
    expect(await screen.findByRole('heading', { name: 'Closest natural actives' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Regulatory' })).toBeNull();
  });

  it('lists CosIng entries or "not cited", and downloads only the files the API lists', async () => {
    serve(STATE);
    renderPanel();
    const box = await screen.findByRole('region', { name: 'Regulatory' });
    expect(box).toHaveTextContent('inci name: TESTUS PLANTUS LEAF EXTRACT');
    expect(box).toHaveTextContent('Fictivus herba — not cited');
    expect(box).toHaveTextContent('Compound alpha — Annex III, entry 0');
    expect(box).toHaveTextContent('Compound beta — not cited');
    expect(box).toHaveTextContent('Synthetic regulation statement.');
    expect(box).toHaveTextContent('Matching is by name');

    const createObjectURL = jest.fn(() => 'blob:x');
    const revokeObjectURL = jest.fn();
    Object.assign(window.URL, { createObjectURL, revokeObjectURL });
    // jsdom does not navigate: the click on the temporary link is only observed.
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const buttons = ['Expected vs observed (CSV)', 'Connectivity, best per reference (CSV)', 'Claims map positions (CSV)', 'Figure A (SVG)', 'Figure B (SVG)'];
    for (const name of buttons) expect(screen.getByRole('button', { name })).toBeInTheDocument();

    get.mockResolvedValueOnce({ data: new Blob(['a,b']) });
    fireEvent.click(screen.getByRole('button', { name: 'Expected vs observed (CSV)' }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(SHOWN.tables!.expected_vs_observed, { responseType: 'blob' }),
    );
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});
