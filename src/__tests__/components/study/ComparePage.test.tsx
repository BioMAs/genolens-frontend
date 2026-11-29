/**
 * Comparer : une page pour deux comparaisons (le nuage de contrastes) ou pour trois à cinq (le
 * Venn), à la place des pages « multi-comparison » et « contrast-scatter ».
 *
 * Les hooks de données sont réels, `api` est simulé et routé par URL. Le Venn est un témoin qui
 * affiche ses propriétés ; le nuage est le vrai, avec recharts remplacé (dans jsdom
 * `ResponsiveContainer` n'a aucune taille) : ce qu'on vérifie est ce qui part vers le serveur et
 * ce que la page en montre — les cinq chiffres, les verrous, les seuils de l'étude.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ComparePage from '@/components/study/ComparePage';
import ComparePageRoute from '@/app/projects/[id]/compare/page';
import type { ContrastScatterResult } from '@/hooks/useContrastScatter';
import { ThemeProvider } from '@/contexts/ThemeContext';
import api from '@/utils/api';
import {
  DatasetStatus,
  DatasetType,
  SelfServiceAnalysisStatus,
  type Dataset,
  type SelfServiceAnalysis,
} from '@/types';
import { DEFAULT_THRESHOLDS } from '@/utils/volcano';
import scatterJson from '../../fixtures/contrastScatter.json';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/projects/p1/compare',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

jest.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ScatterChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Scatter: () => null,
  XAxis: () => null,
  YAxis: () => null,
  ZAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ReferenceLine: () => null,
  Legend: () => null,
}));

jest.mock('@/components/MultiComparisonVenn', () => ({
  __esModule: true,
  default: (props: {
    pathDatasetId: string;
    thresholds: unknown;
    initialSelected?: string[];
    comparisons: Array<{ key: string }>;
  }) => (
    <div
      data-testid="venn"
      data-props={JSON.stringify({
        pathDatasetId: props.pathDatasetId,
        thresholds: props.thresholds,
        initialSelected: props.initialSelected,
        available: props.comparisons.map((c) => c.key),
      })}
    />
  ),
}));

const SPACED = 'UVB 24 h + active';

const scatterResult = () => JSON.parse(JSON.stringify(scatterJson)) as ContrastScatterResult;

/** Un jeu DEG « global » : ses comparaisons sont une table indexée par leur nom. */
function degDataset(id: string, name: string, comparisonNames: string[]): Dataset {
  return {
    id,
    project_id: 'p1',
    name,
    type: DatasetType.DEG,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    dataset_metadata: {
      comparisons: Object.fromEntries(comparisonNames.map((n) => [n, { deg_total: 10 }])),
    },
  } as Dataset;
}

const ONE_ANALYSIS = [
  degDataset('deg-1', 'Analysis A', [
    'KO_vs_WT',
    'HET_vs_WT',
    SPACED,
    'OTHER_vs_WT',
    'FOURTH_vs_WT',
    'FIFTH_vs_WT',
  ]),
];

/**
 * Un jeu DEG tel que le pipeline l'écrit : une comparaison, et le jeu porte son nom. Seule
 * l'analyse (`analysis_id`) dit d'où il vient.
 */
function pipelineDeg(id: string, comparisonName: string, analysisId: string): Dataset {
  return {
    id,
    project_id: 'p1',
    name: comparisonName,
    type: DatasetType.DEG,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    dataset_metadata: { analysis_id: analysisId, comparison_name: comparisonName },
  } as Dataset;
}

/** Une analyse de l'étude : seuls son identifiant et son nom comptent ici. */
function analysisNamed(id: string, name: string): SelfServiceAnalysis {
  return {
    id,
    project_id: 'p1',
    name,
    status: SelfServiceAnalysisStatus.DONE,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  } as unknown as SelfServiceAnalysis;
}

/**
 * Deux analyses de l'étude portent chacune une comparaison « Re-run » ; la première porte aussi
 * « KO_vs_WT ». Les jeux ont le nom de leur comparaison, comme en production : les noms de jeux ne
 * distinguent donc rien.
 */
const TWO_ANALYSES = [
  pipelineDeg('deg-a', 'Re-run', 'a1'),
  pipelineDeg('deg-a2', 'KO_vs_WT', 'a1'),
  pipelineDeg('deg-b', 'Re-run', 'a2'),
];
const ANALYSES_OF_TWO = [analysisNamed('a1', 'First run'), analysisNamed('a2', 'Re-run with new parameters')];

let datasets: Dataset[];
/** Ce que `/analyses` sert ; `null` : la requête n'aboutit pas. */
let analyses: SelfServiceAnalysis[] | null;
let analysesRequest: Promise<unknown> | null;
let profile: Record<string, unknown>;
let profileRequest: Promise<unknown> | null;

function routeApi() {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/projects/p1') return { data: { id: 'p1', name: 'Skin Study' } };
    if (url === '/datasets/project/p1') return { data: datasets };
    if (url === '/analyses') {
      if (analysesRequest) await analysesRequest;
      if (!analyses) throw new Error('analyses unavailable');
      return { data: { items: analyses, total: analyses.length } };
    }
    if (url === '/users/me') {
      if (profileRequest) await profileRequest;
      return { data: profile };
    }
    throw new Error(`unexpected GET ${url}`);
  });
  mockApi.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/logfc-scatter')) return { data: scatterResult() };
    throw new Error(`unexpected POST ${url}`);
  });
}

const scatterCalls = () =>
  mockApi.post.mock.calls.filter(([url]) => String(url).endsWith('/logfc-scatter'));

function renderCompare(names: string[], datasetIds?: string[], projectId = 'p1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ComparePage projectId={projectId} names={names} datasetIds={datasetIds} />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const first = () => screen.getByRole('combobox', { name: /First comparison/ });
const second = () => screen.getByRole('combobox', { name: /Second comparison/ });
const vennProps = () =>
  JSON.parse(screen.getByTestId('venn').getAttribute('data-props') ?? 'null') as {
    pathDatasetId: string;
    thresholds: { padj: number; logfc: number };
    initialSelected: string[];
    available: string[];
  };
const plot = () => screen.findByRole('heading', { name: 'log2FC scatter' });

/**
 * Le chiffre d'une des cinq cases : sa légende est le terme, le nombre la définition. Cherché dans
 * la liste des cinq : le tableau des gènes nomme ses groupes avec les mêmes mots.
 */
const figure = (label: string) =>
  within(screen.getByLabelText('How the two comparisons overlap'))
    .getByText(label)
    .parentElement?.querySelector('dd')?.textContent;

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  datasets = ONE_ANALYSIS;
  analyses = ANALYSES_OF_TWO;
  analysesRequest = null;
  profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: true };
  profileRequest = null;
  routeApi();
});

describe('Comparer — deux comparaisons', () => {
  it('draws the contrast scatter, with the two comparisons in the two selectors', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    expect(await plot()).toBeInTheDocument();
    expect(first()).toHaveValue('deg-1::KO_vs_WT');
    expect(second()).toHaveValue('deg-1::HET_vs_WT');
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(screen.queryByText('Pick two comparisons to compare.')).not.toBeInTheDocument();
  });

  it('shows the five figures, counted from the response the plot is drawn from', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    await plot();

    expect(figure('Up in both')).toBe('2');
    expect(figure('Down in both')).toBe('1');
    expect(figure('Only in the first')).toBe('2');
    expect(figure('Only in the second')).toBe('1');
    expect(figure('Opposite directions')).toBe('1');
  });

  // R87 : un terme, un compte. « Only in the first » est celui de la case, de la légende et du
  // tableau (`specific_a`) ; les gènes que l'autre comparaison n'a pas testés se disent autrement.
  it('names a single count "Only in the first" on the page, and says the other one differently', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    await plot();

    expect(figure('Only in the first')).toBe('2');
    expect(figure('Only in the second')).toBe('1');
    expect(screen.getByText(/Not tested in the second/)).toHaveTextContent('4');
    expect(screen.getByText(/Not tested in the first/)).toHaveTextContent('5');
    expect(screen.queryByText(/Only in the (first|second) \(not tested/)).not.toBeInTheDocument();
  });

  it('asks the server once: the figures and the plot share one response', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    await plot();
    // Un instant de plus : une seconde requête, si elle existait, partirait au montage.
    await waitFor(() => expect(figure('Up in both')).toBe('2'));

    expect(scatterCalls()).toHaveLength(1);
  });

  it('shows the figures only for two comparisons', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED]);

    await screen.findByTestId('venn');
    expect(screen.queryByText('Up in both')).not.toBeInTheDocument();
    expect(screen.queryByText('Opposite directions')).not.toBeInTheDocument();
  });

  it('puts the first comparison on the x axis and says so in its selector', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    await plot();

    expect(screen.getByLabelText('First comparison (x axis)')).toBe(first());
    expect(screen.getByLabelText('Second comparison (y axis)')).toBe(second());
  });

  it('changes the address when a selector changes, keeping the dataset beside each name', async () => {
    const user = userEvent.setup();
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    await plot();

    await user.selectOptions(second(), 'deg-1::UVB 24 h + active');

    expect(mockReplace).toHaveBeenCalledWith(
      `/projects/p1/compare?c=KO_vs_WT&ds=deg-1&c=${encodeURIComponent(SPACED)}&ds=deg-1`
    );
  });
});

describe('Comparer — trois à cinq', () => {
  it('opens the Venn with those comparisons ticked, in the order of the address', async () => {
    renderCompare(['HET_vs_WT', 'KO_vs_WT', SPACED]);

    await screen.findByTestId('venn');
    expect(vennProps().initialSelected).toEqual([
      'deg-1::HET_vs_WT',
      'deg-1::KO_vs_WT',
      `deg-1::${SPACED}`,
    ]);
    expect(vennProps().pathDatasetId).toBe('deg-1');
    // Son sélecteur à lui reste : toutes les comparaisons de l'étude lui sont données.
    expect(vennProps().available).toHaveLength(6);
  });

  it('shows no selector pair and requests no scatter', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED]);

    await screen.findByTestId('venn');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
  });

  it('takes five at most', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED, 'OTHER_vs_WT', 'FOURTH_vs_WT', 'FIFTH_vs_WT']);

    await screen.findByTestId('venn');
    expect(vennProps().initialSelected).toHaveLength(5);
    expect(screen.getByText(/Only the first five are compared/)).toBeInTheDocument();
  });
});

describe('Comparer — moins de deux comparaisons valides', () => {
  it('shows the two selectors and asks to pick two, fetching nothing', async () => {
    renderCompare([]);

    expect(await screen.findByText('Pick two comparisons to compare.')).toBeInTheDocument();
    expect(first()).toHaveDisplayValue('Choose a comparison');
    expect(second()).toHaveDisplayValue('Choose a comparison');
    expect(scatterCalls()).toHaveLength(0);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('keeps the one comparison it has, and asks for the other', async () => {
    renderCompare(['KO_vs_WT']);

    expect(await screen.findByText('Pick two comparisons to compare.')).toBeInTheDocument();
    expect(first()).toHaveValue('deg-1::KO_vs_WT');
    expect(second()).toHaveDisplayValue('Choose a comparison');
    expect(scatterCalls()).toHaveLength(0);
  });

  it('says in its selector that a name is not in the study', async () => {
    renderCompare(['KO_vs_WT', 'Ghost_vs_WT']);

    expect(await screen.findByText('Pick two comparisons to compare.')).toBeInTheDocument();
    expect(first()).toHaveValue('deg-1::KO_vs_WT');
    expect(second()).toHaveDisplayValue('Ghost_vs_WT is not in this study');
    expect(scatterCalls()).toHaveLength(0);
  });

  it('compares once the missing one is picked', async () => {
    const user = userEvent.setup();
    renderCompare(['KO_vs_WT', 'Ghost_vs_WT']);
    await screen.findByText('Pick two comparisons to compare.');

    await user.selectOptions(second(), 'deg-1::HET_vs_WT');

    expect(mockReplace).toHaveBeenCalledWith(
      '/projects/p1/compare?c=KO_vs_WT&ds=deg-1&c=HET_vs_WT&ds=deg-1'
    );
  });

  it('counts the same comparison twice as one', async () => {
    renderCompare(['KO_vs_WT', 'KO_vs_WT']);

    expect(await screen.findByText('Pick two comparisons to compare.')).toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
  });

  it('says there is nothing to compare in a study with fewer than two comparisons', async () => {
    datasets = [degDataset('deg-1', 'Analysis A', ['KO_vs_WT'])];
    renderCompare([]);

    expect(await screen.findByText(/at least two comparisons/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to the study/ })).toHaveAttribute('href', '/projects/p1');
  });
});

describe('Comparer — le Venn depuis une page vide (R84)', () => {
  const studyLine = 'Tick three to five comparisons on the study page to compare them in a Venn diagram.';
  const sectionTitle = { level: 2, name: 'Three to five comparisons' } as const;

  it('mounts the Venn with no comparison ticked, for a plan that includes it', async () => {
    renderCompare([]);

    expect(await screen.findByRole('heading', sectionTitle)).toBeInTheDocument();
    const props = vennProps();
    // Rien de coché : l'ancienne page Venn s'ouvrait ainsi, et l'analyse attend « Generate ».
    expect(props.initialSelected).toBeUndefined();
    expect(props.available).toHaveLength(6);
    expect(props.pathDatasetId).toBe('deg-1');
    expect(props.thresholds).toEqual(DEFAULT_THRESHOLDS);
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: studyLine })).not.toBeInTheDocument();
  });

  it('gives the Venn the study thresholds', async () => {
    window.localStorage.setItem('gl-thresholds:p1', JSON.stringify({ padj: 0.01, logfc: 1 }));
    renderCompare([]);

    await screen.findByTestId('venn');
    expect(vennProps().thresholds).toEqual({ padj: 0.01, logfc: 1 });
  });

  it('keeps it beside the two scatter selectors, whatever the scientific module', async () => {
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    renderCompare([]);

    await screen.findByTestId('venn');
    expect(first()).toHaveDisplayValue('Choose a comparison');
    expect(screen.getByText('Pick two comparisons to compare.')).toBeInTheDocument();
  });

  it('is there for an admin whatever the plan', async () => {
    profile = { role: 'ADMIN', subscription_plan: 'STARTER', has_scientific_module: false };
    renderCompare([]);

    expect(await screen.findByTestId('venn')).toBeInTheDocument();
  });

  it('is there with one comparison picked and a name the study does not know', async () => {
    renderCompare(['KO_vs_WT', 'Ghost_vs_WT']);

    expect(await screen.findByRole('heading', sectionTitle)).toBeInTheDocument();
    expect(vennProps().initialSelected).toBeUndefined();
  });

  it('is a line that links to the study on a plan without it, mounting and fetching nothing', async () => {
    profile = { role: 'USER', subscription_plan: 'STARTER', has_scientific_module: true };
    renderCompare([]);

    expect(await screen.findByRole('link', { name: studyLine })).toHaveAttribute('href', '/projects/p1');
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', sectionTitle)).not.toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('says the same line when the profile cannot be read, and mounts nothing', async () => {
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/projects/p1') return { data: { id: 'p1', name: 'Skin Study' } };
      if (url === '/datasets/project/p1') return { data: datasets };
      if (url === '/analyses') return { data: { items: [], total: 0 } };
      throw new Error(`unreachable ${url}`);
    });
    renderCompare([]);

    // `useUserProfile` retente une fois, après une seconde : on laisse le temps.
    expect(await screen.findByRole('link', { name: studyLine }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();
  }, 10000);

  it('mounts nothing and says nothing while the profile is on its way', async () => {
    let release: (value?: unknown) => void = () => {};
    profileRequest = new Promise((resolve) => {
      release = resolve;
    });
    renderCompare([]);

    await screen.findByRole('combobox', { name: /First comparison/ });
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: studyLine })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', sectionTitle)).not.toBeInTheDocument();

    release();
    expect(await screen.findByTestId('venn')).toBeInTheDocument();
  });

  it('is not added once two or more comparisons are compared', async () => {
    const { unmount } = renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    await plot();
    expect(screen.queryByRole('heading', sectionTitle)).not.toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    unmount();

    renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED]);
    await screen.findByTestId('venn');
    expect(screen.queryByRole('heading', sectionTitle)).not.toBeInTheDocument();
    expect(screen.getAllByTestId('venn')).toHaveLength(1);
  });

  it('is not offered in a study with fewer than two comparisons', async () => {
    datasets = [degDataset('deg-1', 'Analysis A', ['KO_vs_WT'])];
    renderCompare([]);

    expect(await screen.findByText(/at least two comparisons/)).toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: studyLine })).not.toBeInTheDocument();
  });
});

describe('Comparer — épinglée par jeu (R71, R82)', () => {
  it('compares two same-named comparisons of two analyses as two different datasets, named by analysis', async () => {
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'Re-run'], ['deg-a', 'deg-b']);

    await plot();
    expect(scatterCalls()).toHaveLength(1);
    expect(mockApi.post.mock.calls[0][0]).toBe('/datasets/deg-a/logfc-scatter');
    // Le jeu porte le nom de la comparaison : ce sont les analyses qui nomment les deux.
    expect(mockApi.post.mock.calls[0][1]).toMatchObject({
      comparison_refs: [
        { dataset_id: 'deg-a', comparison_name: 'Re-run', label: 'First run: Re-run' },
        {
          dataset_id: 'deg-b',
          comparison_name: 'Re-run',
          label: 'Re-run with new parameters: Re-run',
        },
      ],
    });
    expect(first()).toHaveDisplayValue('First run: Re-run');
    expect(second()).toHaveDisplayValue('Re-run with new parameters: Re-run');
  });

  it('names by analysis only the comparisons whose name repeats', async () => {
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'KO_vs_WT'], ['deg-a', 'deg-a2']);
    await plot();

    expect(within(first()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'First run: Re-run',
      'KO_vs_WT',
      'Re-run with new parameters: Re-run',
    ]);
  });

  it('names the comparisons of a deleted analysis "deleted analysis"', async () => {
    datasets = TWO_ANALYSES;
    analyses = [analysisNamed('a2', 'Re-run with new parameters')];
    renderCompare(['Re-run', 'Re-run'], ['deg-a', 'deg-b']);
    await plot();

    expect(first()).toHaveDisplayValue('deleted analysis: Re-run');
    expect(second()).toHaveDisplayValue('Re-run with new parameters: Re-run');
  });

  it('asks the server once, with the analysis names, not before the analyses are known', async () => {
    let release: (value?: unknown) => void = () => {};
    analysesRequest = new Promise((resolve) => {
      release = resolve;
    });
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'Re-run'], ['deg-a', 'deg-b']);

    await screen.findByText('Loading…');
    // Un instant : une requête qui partirait avec des libellés provisoires partirait avant.
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/analyses', expect.anything()));
    expect(scatterCalls()).toHaveLength(0);

    release();
    await plot();
    expect(scatterCalls()).toHaveLength(1);
    expect(mockApi.post.mock.calls[0][1]).toMatchObject({
      comparison_refs: [{ label: 'First run: Re-run' }, { label: 'Re-run with new parameters: Re-run' }],
    });
  });

  it('still compares when the analyses cannot be read, with the labels the datasets give', async () => {
    datasets = TWO_ANALYSES;
    analyses = null;
    renderCompare(['Re-run', 'Re-run'], ['deg-a', 'deg-b']);

    await plot();
    // Rien à nommer : le jeu porte le nom de la comparaison, d'où un numéro.
    expect(first()).toHaveDisplayValue('Re-run');
    expect(second()).toHaveDisplayValue('Re-run (2)');
    expect(scatterCalls()).toHaveLength(1);
  });

  it('pins the second one even when it is listed first in the study', async () => {
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'KO_vs_WT'], ['deg-b', 'deg-a2']);

    await plot();
    expect(mockApi.post.mock.calls[0][1]).toMatchObject({
      comparison_refs: [
        { dataset_id: 'deg-b', comparison_name: 'Re-run' },
        { dataset_id: 'deg-a2', comparison_name: 'KO_vs_WT' },
      ],
    });
  });

  it('still resolves an old link that carries names only, by the first dataset that has the name', async () => {
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'KO_vs_WT']);

    await plot();
    expect(mockApi.post.mock.calls[0][1]).toMatchObject({
      comparison_refs: [
        { dataset_id: 'deg-a', comparison_name: 'Re-run' },
        { dataset_id: 'deg-a2', comparison_name: 'KO_vs_WT' },
      ],
    });
  });

  it('does not fall back to another dataset when the pinned one has no such name', async () => {
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'KO_vs_WT'], ['deg-a', 'deg-b']);

    expect(await screen.findByText('Pick two comparisons to compare.')).toBeInTheDocument();
    expect(second()).toHaveDisplayValue('KO_vs_WT is not in this study');
    expect(scatterCalls()).toHaveLength(0);
  });

  it('writes both when a selector changes in a study with same-named comparisons', async () => {
    const user = userEvent.setup();
    datasets = TWO_ANALYSES;
    renderCompare(['Re-run', 'KO_vs_WT'], ['deg-a', 'deg-a2']);
    await plot();

    await user.selectOptions(second(), 'deg-b::Re-run');

    expect(mockReplace).toHaveBeenCalledWith(
      '/projects/p1/compare?c=Re-run&ds=deg-a&c=Re-run&ds=deg-b'
    );
  });

  it('round-trips a name with a slash and accents, pinned to its dataset', async () => {
    const user = userEvent.setup();
    const odd = 'Été / contrôle vs UVB';
    datasets = [pipelineDeg('deg-a', odd, 'a1'), pipelineDeg('deg-b', odd, 'a2'), pipelineDeg('deg-c', 'KO_vs_WT', 'a2')];
    renderCompare([odd, 'KO_vs_WT'], ['deg-a', 'deg-c']);
    await plot();

    await user.selectOptions(second(), 'deg-b::' + odd);

    expect(mockReplace).toHaveBeenCalledWith(
      `/projects/p1/compare?c=${encodeURIComponent(odd)}&ds=deg-a&c=${encodeURIComponent(odd)}&ds=deg-b`
    );
  });
});

describe('Comparer — les verrous (R80)', () => {
  it('locks two comparisons without the scientific module nor a multi-comparison plan, mounting and fetching nothing', async () => {
    profile = { role: 'USER', subscription_plan: 'STARTER', has_scientific_module: false };
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    expect(
      await screen.findByRole('heading', { name: 'Contrast scatter needs the scientific module' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask for access' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'log2FC scatter' })).not.toBeInTheDocument();
    expect(screen.queryByText('Up in both')).not.toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('locks three to five on a plan without multi-comparison, with the link to the plans', async () => {
    profile = { role: 'USER', subscription_plan: 'STARTER', has_scientific_module: true };
    renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED]);

    expect(
      await screen.findByRole('heading', { name: 'Comparing three to five needs a Pro or Enterprise plan' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View plans' })).toHaveAttribute('href', '/pricing');
    expect(screen.queryByRole('button', { name: 'Ask for access' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
  });

  it('does not ask the scientific module of the Venn, nor a plan of the scatter', async () => {
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    const { unmount } = renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED]);
    expect(await screen.findByTestId('venn')).toBeInTheDocument();
    unmount();

    profile = { role: 'USER', subscription_plan: 'STARTER', has_scientific_module: true };
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    expect(await plot()).toBeInTheDocument();
  });

  it('lets an admin through both, whatever the plan and the modules', async () => {
    profile = { role: 'ADMIN', subscription_plan: 'STARTER', has_scientific_module: false };
    const { unmount } = renderCompare(['KO_vs_WT', 'HET_vs_WT']);
    expect(await plot()).toBeInTheDocument();
    unmount();

    renderCompare(['KO_vs_WT', 'HET_vs_WT', SPACED]);
    expect(await screen.findByTestId('venn')).toBeInTheDocument();
  });

  it('mounts nothing and fetches nothing while the profile is on its way', async () => {
    let release: (value?: unknown) => void = () => {};
    profileRequest = new Promise((resolve) => {
      release = resolve;
    });
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    await screen.findByRole('combobox', { name: /First comparison/ });
    expect(screen.queryByRole('heading', { name: /needs the scientific module/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'log2FC scatter' })).not.toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);

    release();
    expect(await plot()).toBeInTheDocument();
  });

  it('locks everything when the profile cannot be read', async () => {
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/projects/p1') return { data: { id: 'p1', name: 'Skin Study' } };
      if (url === '/datasets/project/p1') return { data: datasets };
      throw new Error(`unreachable ${url}`);
    });
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    // `useUserProfile` retente une fois, après une seconde : on laisse le temps.
    expect(
      await screen.findByRole(
        'heading',
        { name: 'Contrast scatter needs the scientific module' },
        { timeout: 4000 }
      )
    ).toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
  }, 10000);
});

describe('Comparer — deux comparaisons sans le module scientifique (R81)', () => {
  const twoNames = ['KO_vs_WT', 'HET_vs_WT'];

  it('opens the two-set Venn, pre-selected, for a plan with multi-comparison but no scientific module', async () => {
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    renderCompare(twoNames);

    expect(await screen.findByTestId('venn')).toBeInTheDocument();
    expect(vennProps().initialSelected).toEqual(['deg-1::KO_vs_WT', 'deg-1::HET_vs_WT']);
    expect(vennProps().pathDatasetId).toBe('deg-1');
    expect(vennProps().available).toHaveLength(6);
  });

  it('requests no contrast scatter and shows neither the plot nor the five figures', async () => {
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    renderCompare(twoNames);

    await screen.findByTestId('venn');
    expect(scatterCalls()).toHaveLength(0);
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'log2FC scatter' })).not.toBeInTheDocument();
    expect(screen.queryByText('Up in both')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /needs the scientific module/ })).not.toBeInTheDocument();
  });

  it('leaves the choice of comparisons to the Venn picker, not to the two scatter selectors', async () => {
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    renderCompare(twoNames);

    await screen.findByTestId('venn');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('gives the Venn the study thresholds', async () => {
    window.localStorage.setItem('gl-thresholds:p1', JSON.stringify({ padj: 0.01, logfc: 1 }));
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    renderCompare(twoNames);

    await screen.findByTestId('venn');
    expect(vennProps().thresholds).toEqual({ padj: 0.01, logfc: 1 });
  });

  it('shows the scatter, not the Venn, once the scientific module is there', async () => {
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: true };
    renderCompare(twoNames);

    expect(await plot()).toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
  });

  it('locks it with the scientific copy for a user with neither, fetching nothing', async () => {
    profile = { role: 'USER', subscription_plan: 'STARTER', has_scientific_module: false };
    renderCompare(twoNames);

    expect(
      await screen.findByRole('heading', { name: 'Contrast scatter needs the scientific module' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask for access' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View plans' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('mounts neither while the profile is on its way, and lands on the Venn once it is there', async () => {
    let release: (value?: unknown) => void = () => {};
    profileRequest = new Promise((resolve) => {
      release = resolve;
    });
    profile = { role: 'USER', subscription_plan: 'TEAM', has_scientific_module: false };
    renderCompare(twoNames);

    await screen.findByRole('combobox', { name: /First comparison/ });
    expect(screen.queryByTestId('venn')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /needs the scientific module/ })).not.toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalled();

    release();
    expect(await screen.findByTestId('venn')).toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
  });
});

describe('Comparer — les seuils de l\'étude (R65, R78)', () => {
  const twoNames = ['KO_vs_WT', 'HET_vs_WT'];
  const threeNames = ['KO_vs_WT', 'HET_vs_WT', SPACED];

  it('sends the study thresholds with the scatter request', async () => {
    window.localStorage.setItem('gl-thresholds:p1', JSON.stringify({ padj: 0.01, logfc: 1 }));
    renderCompare(twoNames);
    await plot();

    expect(mockApi.post.mock.calls[0][1]).toMatchObject({ padj_threshold: 0.01, logfc_threshold: 1 });
  });

  it('passes the study thresholds to the Venn', async () => {
    window.localStorage.setItem('gl-thresholds:p1', JSON.stringify({ padj: 0.01, logfc: 1 }));
    renderCompare(threeNames);
    await screen.findByTestId('venn');

    expect(vennProps().thresholds).toEqual({ padj: 0.01, logfc: 1 });
  });

  it('uses the ingestion defaults when the study has no setting', async () => {
    renderCompare(twoNames);
    await plot();
    expect(mockApi.post.mock.calls[0][1]).toMatchObject({
      padj_threshold: DEFAULT_THRESHOLDS.padj,
      logfc_threshold: DEFAULT_THRESHOLDS.logfc,
    });
  });

  it('passes the ingestion defaults to the Venn when the study has no setting', async () => {
    renderCompare(threeNames);
    await screen.findByTestId('venn');

    expect(vennProps().thresholds).toEqual(DEFAULT_THRESHOLDS);
  });

  it('keeps the setting of another study out of the scatter and the Venn', async () => {
    window.localStorage.setItem('gl-thresholds:p2', JSON.stringify({ padj: 0.001, logfc: 3 }));
    const { unmount } = renderCompare(twoNames);
    await plot();
    expect(mockApi.post.mock.calls[0][1]).toMatchObject({
      padj_threshold: DEFAULT_THRESHOLDS.padj,
      logfc_threshold: DEFAULT_THRESHOLDS.logfc,
    });
    unmount();

    renderCompare(threeNames);
    await screen.findByTestId('venn');
    expect(vennProps().thresholds).toEqual(DEFAULT_THRESHOLDS);
  });

  it('states the thresholds, strictly worded and read-only', async () => {
    window.localStorage.setItem('gl-thresholds:p1', JSON.stringify({ padj: 0.01, logfc: 1 }));
    renderCompare(twoNames);
    await plot();

    expect(screen.getByText('Thresholds: padj < 0.01, |log2FC| > 1')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });
});

describe('Comparer — l\'adresse', () => {
  it('is what /projects/{id}/compare renders, with the names read from ?c= and the datasets from ?ds=', async () => {
    const page = await ComparePageRoute({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({ c: [SPACED, 'KO_vs_WT'], ds: ['deg-1', 'deg-2'] }),
    });

    expect(page.type).toBe(ComparePage);
    expect(page.props).toEqual({
      projectId: 'p1',
      names: [SPACED, 'KO_vs_WT'],
      datasetIds: ['deg-1', 'deg-2'],
    });
  });

  it('reads a name with spaces and a plus sign back as it was written', async () => {
    const parsed = new URLSearchParams('c=UVB%2024%20h%20%2B%20active&c=KO_vs_WT');
    const page = await ComparePageRoute({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({ c: parsed.getAll('c') }),
    });
    expect((page.props as { names: string[] }).names).toEqual([SPACED, 'KO_vs_WT']);

    renderCompare((page.props as { names: string[] }).names);
    await plot();
    expect(first()).toHaveDisplayValue(SPACED);
  });
});

describe('Comparer — l\'en-tête et l\'attente', () => {
  it('names the page', async () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    expect(await screen.findByRole('heading', { level: 1, name: 'Compare' })).toBeInTheDocument();
  });

  it('says so when the study cannot be read', async () => {
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/users/me') return { data: profile };
      throw new Error(`failed ${url}`);
    });
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    expect(await screen.findByText('Failed to load the study.')).toBeInTheDocument();
    expect(scatterCalls()).toHaveLength(0);
  });

  it('waits for the study before drawing selectors', () => {
    renderCompare(['KO_vs_WT', 'HET_vs_WT']);

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(within(document.body).queryByRole('combobox')).not.toBeInTheDocument();
  });
});
