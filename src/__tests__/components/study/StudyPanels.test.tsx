/**
 * Les quatre volets de l'étude, repliés : ce que l'onglet Datasets, la page d'analyse, le menu ⋯
 * et l'onglet History montraient, rangé en quatre questions.
 *
 * Les hooks de données sont réels, `api` est simulé et routé par URL. Les gestionnaires montés
 * (signets, listes, ensembles, historique, ACP) sont des témoins qui affichent leurs propriétés.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/contexts/ThemeContext';
import StudyPanels from '@/components/study/StudyPanels';
import type { ComparisonSummary } from '@/hooks/useProjectData';
import type { ModuleAccess } from '@/hooks/useModuleAccess';
import api from '@/utils/api';
import {
  DatasetStatus,
  DatasetType,
  SelfServiceAnalysisStatus,
  type Dataset,
  type SelfServiceAnalysis,
} from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

jest.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'owner@example.com' }, loading: false }),
}));

const ALL_ACCESS: ModuleAccess = {
  skin: true,
  targets: true,
  science: true,
  report: true,
  ai: true,
  loaded: true,
};
/**
 * Les droits servis aux volets ; `null` laisse le vrai `useModuleAccess` lire `/users/me` (le
 * profil de `mockProfile`), pour vérifier le contournement par rôle.
 */
let mockAccess: ModuleAccess | null = ALL_ACCESS;
jest.mock('@/hooks/useModuleAccess', () => {
  const actual = jest.requireActual('@/hooks/useModuleAccess');
  return {
    useModuleAccess: () => {
      const real = actual.useModuleAccess();
      return mockAccess ?? real;
    },
  };
});
let mockProfile: Record<string, unknown> = { id: 'u1', role: 'USER', has_scientific_module: false };
jest.mock('@/hooks/useModuleAccessRequest', () => ({
  useModuleAccessRequest: () => ({
    request: jest.fn(),
    reset: jest.fn(),
    pending: null,
    notice: null,
    requested: [],
  }),
}));

function mockStub(testId: string) {
  return function Stub(props: Record<string, unknown>) {
    return <div data-testid={testId} data-props={JSON.stringify(props)} />;
  };
}
jest.mock('@/components/PCAPlot', () => ({ __esModule: true, default: mockStub('pca-plot') }));
jest.mock('@/components/UMAPPlot', () => ({ __esModule: true, default: mockStub('umap-plot') }));
jest.mock('@/components/ProjectHistory', () => ({ __esModule: true, default: mockStub('project-history') }));
jest.mock('@/components/BookmarkManager', () => ({ __esModule: true, default: mockStub('bookmarks') }));
jest.mock('@/components/GeneListManager', () => ({ __esModule: true, default: mockStub('gene-lists') }));
jest.mock('@/components/CustomGeneSetManager', () => ({
  __esModule: true,
  default: mockStub('custom-gene-sets'),
}));
jest.mock('@/components/DEGPatternsView', () => ({ __esModule: true, default: mockStub('deg-patterns') }));
// The Plotly canvas of the sample correlation: its numbers are tested in sampleCorrelation.test.
jest.mock('next/dynamic', () => () => () => null);

const propsOf = (testId: string) =>
  JSON.parse(screen.getByTestId(testId).getAttribute('data-props') ?? '{}');

function dataset(partial: Partial<Dataset> & Pick<Dataset, 'id' | 'type' | 'name'>): Dataset {
  return {
    project_id: 'p1',
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    ...partial,
  } as Dataset;
}

const QC_REPORT = {
  total_input_samples: 6,
  samples_passed: 5,
  samples_removed: 1,
  removed_sample_ids: ['s6'],
  genes_before_filter: 20000,
  genes_after_filter: 14000,
  genes_removed: 6000,
  min_reads_threshold: 100000,
  min_genes_threshold: 500,
  min_count_threshold: 10,
  min_reps_threshold: 2,
  design_formula: '~ condition',
  has_batch_correction: false,
};

const DATASETS: Dataset[] = [
  dataset({ id: 'matrix-1', name: 'counts.tsv', type: DatasetType.MATRIX }),
  dataset({ id: 'samples-1', name: 'samples.tsv', type: DatasetType.METADATA_SAMPLE }),
  dataset({
    id: 'contrasts-1',
    name: 'contrasts.tsv',
    type: DatasetType.METADATA_CONTRAST,
    status: DatasetStatus.PROCESSING,
  }),
  dataset({
    id: 'vst-1',
    name: 'VST matrix',
    type: DatasetType.MATRIX,
    dataset_metadata: { source: 'vst', analysis_id: 'a1', qc_report: QC_REPORT },
  }),
  dataset({
    id: 'deg-1',
    name: 'DEG KO vs WT',
    type: DatasetType.DEG,
    dataset_metadata: { analysis_id: 'a1', comparison_name: 'KO_vs_WT' },
  }),
  dataset({ id: 'deg-2', name: 'Uploaded DEG', type: DatasetType.DEG }),
];

const COMPARISONS: ComparisonSummary[] = [
  {
    name: 'KO_vs_WT',
    deg_up: 10,
    deg_down: 5,
    deg_total: 15,
    has_enrichment: false,
    dataset_id: 'deg-1',
    dataset_type: 'SINGLE',
  },
  {
    name: 'Treated_vs_Control',
    deg_up: 3,
    deg_down: 2,
    deg_total: 5,
    has_enrichment: false,
    dataset_id: 'deg-2',
    dataset_type: 'SINGLE',
  },
];

function analysis(id: string, name: string, status: SelfServiceAnalysisStatus): SelfServiceAnalysis {
  return {
    id,
    project_id: 'p1',
    name,
    data_type: 'transcriptomics',
    status,
    matrix_dataset_id: 'matrix-1',
    samples_dataset_id: 'samples-1',
    comparisons_dataset_id: 'contrasts-1',
    params: {
      design: 'auto',
      fdr: 0.05,
      min_log2fc: 0.58,
      min_reads: 100000,
      min_genes: 500,
      min_count: 10,
      min_reps: 'auto',
      threads: 2,
      de_method: 'deseq2',
    },
    result_dataset_ids: [],
    intermediate_dataset_ids: id === 'a1' ? { vst: 'vst-1' } : {},
    celery_task_id: null,
    current_step: null,
    progress_log: [],
    error_message: null,
    user_id: 'u1',
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  };
}

const ANALYSES = [
  analysis('a1', 'First run', SelfServiceAnalysisStatus.DONE),
  analysis('a2', 'Second run', SelfServiceAnalysisStatus.RUNNING),
];

const SAMPLE_ROWS = [
  { sample_id: 's1', condition: 'KO', batch: 'B1' },
  { sample_id: 's2', condition: 'KO', batch: 'B2' },
  { sample_id: 's3', condition: 'WT', batch: 'B1' },
  { sample_id: 's4', condition: 'WT', batch: 'B2' },
  { sample_id: 's5', condition: 'WT', batch: 'B1' },
];

/** Les jeux et les comparaisons que sert l'étude : une copie par test, qu'un test peut compléter. */
let datasets: Dataset[];
let comparisons: ComparisonSummary[];
/** Les analyses supprimées depuis le début du test : `/analyses` ne les sert plus. */
let deletedAnalyses: Set<string>;
/** Tant qu'elle n'est pas résolue, `/analyses` ne répond pas ; `null` : elle répond aussitôt. */
let analysesRequest: Promise<unknown> | null;
/** `/analyses` n'aboutit pas. */
let analysesFail: boolean;

let ownerId = 'u1';
/** Qui a lancé les analyses ; l'utilisateur courant est `u1`. */
let launcherId = 'u1';
/** Appliqué à chaque analyse servie (une analyse sans matrice, par exemple). */
let analysisOverrides: Partial<SelfServiceAnalysis> = {};
/** Appliqué à une seule analyse servie, après `analysisOverrides`. */
let analysisOverridesById: Record<string, Partial<SelfServiceAnalysis>> = {};
/** Les lignes de chaque feuille d'échantillons servie, par identifiant de jeu. */
let sheetRows: Record<string, Record<string, unknown>[]>;

function routeApi() {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/projects/p1/summary') {
      return {
        data: {
          project: { id: 'p1', name: 'Skin Study', owner_id: ownerId },
          stats: { processing_count: 0 },
          comparisons,
          original_files: [],
        },
      };
    }
    if (url === '/analyses') {
      if (analysesRequest) await analysesRequest;
      if (analysesFail) throw new Error('analyses unavailable');
      const items = ANALYSES.filter((a) => !deletedAnalyses.has(a.id)).map((a) => ({
        ...a,
        user_id: launcherId,
        ...analysisOverrides,
        ...analysisOverridesById[a.id],
      }));
      return { data: { items, total: items.length } };
    }
    if (url === '/datasets/project/p1') return { data: datasets };
    if (url === '/users/me') return { data: mockProfile };
    if (url === '/projects/p1/members') {
      return {
        data: {
          members: [
            { user_id: 'u1', user_email: 'owner@example.com', access_level: 'ADMIN' },
            { user_id: 'u3', user_email: 'reader@example.com', access_level: 'USER' },
          ],
        },
      };
    }
    throw new Error(`unexpected GET ${url}`);
  });
  mockApi.post.mockImplementation(async (url: string) => {
    const sheet = /^\/datasets\/(.+)\/query$/.exec(url);
    if (sheet && sheetRows[sheet[1]]) return { data: { data: sheetRows[sheet[1]] } };
    if (url.endsWith('/reprocess')) return { data: {} };
    throw new Error(`unexpected POST ${url}`);
  });
}

function renderPanels() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      {/* The chart hooks of the sample correlation read the theme, as the app's root provides it. */}
      <ThemeProvider>
        <StudyPanels projectId="p1" />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

/** Ouvre un volet par son titre et rend son contenu. */
async function open(title: string) {
  const user = userEvent.setup();
  const summary = screen.getByText(title);
  await user.click(summary);
  const panel = summary.closest('details') as HTMLElement;
  expect(panel).toHaveAttribute('open');
  return within(panel);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = ALL_ACCESS;
  mockProfile = { id: 'u1', role: 'USER', has_scientific_module: false };
  ownerId = 'u1';
  launcherId = 'u1';
  analysisOverrides = {};
  analysisOverridesById = {};
  sheetRows = { 'samples-1': SAMPLE_ROWS };
  datasets = DATASETS;
  comparisons = COMPARISONS;
  deletedAnalyses = new Set();
  analysesRequest = null;
  analysesFail = false;
  routeApi();
});

describe('StudyPanels — Samples and design', () => {
  it('gives the groups, their replicates and their batches', async () => {
    renderPanels();
    const panel = await open('Samples and design');
    const groups = await panel.findByRole('table', { name: 'Sample groups' });
    await waitFor(() => expect(within(groups).getAllByRole('row')).toHaveLength(3));
    const rows = within(groups)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell').map((c) => c.textContent));
    expect(rows).toEqual([
      ['KO', '2', 'B1, B2'],
      ['WT', '3', 'B1, B2'],
    ]);
  });

  it('draws the PCA of each ready analysis, from its normalized matrix and its samples', async () => {
    renderPanels();
    await open('Samples and design');
    const props = await waitFor(() => propsOf('pca-plot'));
    expect(props.dataset.id).toBe('vst-1');
    expect(props.metadataDataset.id).toBe('samples-1');
    expect(screen.getAllByTestId('pca-plot')).toHaveLength(1);
  });

  it('offers the UMAP of the same matrix, as the analysis page did, mounted only when chosen', async () => {
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Samples and design');
    await waitFor(() => expect(screen.getByTestId('pca-plot')).toBeInTheDocument());
    expect(screen.queryByTestId('umap-plot')).not.toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'PCA' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(panel.getByRole('button', { name: 'UMAP' }));
    expect(propsOf('umap-plot').dataset.id).toBe('vst-1');
    expect(propsOf('umap-plot').metadataDataset.id).toBe('samples-1');
    expect(screen.queryByTestId('pca-plot')).not.toBeInTheDocument();
  });

  it('lists the data files with their type and status, and an Upload link (R62)', async () => {
    renderPanels();
    const panel = await open('Samples and design');
    const files = await panel.findByRole('list', { name: 'Data files' });
    await waitFor(() => expect(within(files).getByText('counts.tsv')).toBeInTheDocument());
    const contrast = within(files).getByText('contrasts.tsv').closest('li') as HTMLElement;
    expect(contrast).toHaveTextContent('METADATA_CONTRAST');
    expect(contrast).toHaveTextContent('PROCESSING');
    expect(within(files).getByText('samples.tsv')).toBeInTheDocument();
    // Les résultats ne sont pas des fichiers de données.
    expect(within(files).queryByText('DEG KO vs WT')).not.toBeInTheDocument();
    expect(panel.getByRole('link', { name: /Upload/ })).toHaveAttribute('href', '/new?project=p1');
  });
});

/** Le tableau des groupes, en lignes de cellules (sans l'en-tête). */
function groupRows(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((c) => c.textContent ?? ''));
}

const DESIGN_SPEC = {
  version: 1 as const,
  factors: [
    { column: 'genotype', role: 'studied' as const },
    { column: 'time', role: 'studied' as const },
  ],
  contrasts: [],
};
const GENOTYPE_ROWS = [
  { sample_id: 's1', condition: 'x', genotype: 'KO', batch: 'B1' },
  { sample_id: 's2', condition: 'x', genotype: 'KO', batch: 'B2' },
  { sample_id: 's3', condition: 'x', genotype: 'WT', batch: 'B1' },
];
const CELLS = { s1: 'KO · T6', s2: 'KO · T6', s3: 'WT · T6', s4: 'WT · T0' };

describe('StudyPanels — the groups come from the sheet and the column of the analysis', () => {
  /** Une seconde feuille, que l'étude liste APRÈS la première : seule l'analyse la désigne. */
  const withSecondSheet = () => [
    ...DATASETS,
    dataset({ id: 'samples-2', name: 'other.tsv', type: DatasetType.METADATA_SAMPLE }),
  ];
  const BASE_PARAMS = ANALYSES[0].params;

  it("reads the sheet and the condition column of the analysis, not the study's first sheet", async () => {
    datasets = withSecondSheet();
    sheetRows['samples-2'] = GENOTYPE_ROWS;
    analysisOverrides = {
      samples_dataset_id: 'samples-2',
      params: { ...BASE_PARAMS, condition_column: 'genotype' },
    };
    renderPanels();
    const panel = await open('Samples and design');
    const groups = await panel.findByRole('table', { name: 'Sample groups' });
    await waitFor(() => expect(groupRows(groups)).toHaveLength(2));
    expect(groupRows(groups)).toEqual([
      ['KO', '2', 'B1, B2'],
      ['WT', '1', 'B1'],
    ]);
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything());
  });

  it("falls back on the study's first sheet for an analysis that names no sheet", async () => {
    analysisOverrides = { samples_dataset_id: null };
    renderPanels();
    const panel = await open('Samples and design');
    const groups = await panel.findByRole('table', { name: 'Sample groups' });
    await waitFor(() => expect(groupRows(groups)).toHaveLength(2));
    expect(groupRows(groups)).toEqual([
      ['KO', '2', 'B1, B2'],
      ['WT', '3', 'B1, B2'],
    ]);
  });

  it('groups by cell in design mode', async () => {
    datasets = DATASETS.map((d) =>
      d.id === 'vst-1'
        ? { ...d, dataset_metadata: { ...d.dataset_metadata, sample_cells: CELLS } }
        : d
    );
    analysisOverrides = { params: { ...BASE_PARAMS, design_spec: DESIGN_SPEC } };
    sheetRows['samples-1'] = [
      { sample_id: 's1', genotype: 'KO', time: 'T6', batch: 'B1' },
      { sample_id: 's2', genotype: 'KO', time: 'T6', batch: 'B2' },
      { sample_id: 's3', genotype: 'WT', time: 'T6', batch: 'B1' },
      { sample_id: 's4', genotype: 'WT', time: 'T0', batch: 'B1' },
      // Écarté de l'analyse : pas de cellule.
      { sample_id: 's5', genotype: 'WT', time: 'T0', batch: 'B2' },
    ];
    renderPanels();
    const panel = await open('Samples and design');
    const groups = await panel.findByRole('table', { name: 'Sample groups' });
    await waitFor(() => expect(groupRows(groups)).toHaveLength(3));
    expect(groupRows(groups)).toEqual([
      ['KO · T6', '2', 'B1, B2'],
      ['WT · T6', '1', 'B1'],
      ['WT · T0', '1', 'B1'],
    ]);
  });

  it('still shows the cells when the sheet of a multi-factor analysis cannot be read', async () => {
    datasets = DATASETS.map((d) =>
      d.id === 'vst-1'
        ? { ...d, dataset_metadata: { ...d.dataset_metadata, sample_cells: CELLS } }
        : d
    );
    analysisOverrides = { params: { ...BASE_PARAMS, design_spec: DESIGN_SPEC } };
    delete sheetRows['samples-1'];
    renderPanels();
    const panel = await open('Samples and design');
    const groups = await panel.findByRole('table', { name: 'Sample groups' });
    expect(groupRows(groups).map(([cell, n]) => [cell, n])).toEqual([
      ['KO · T6', '2'],
      ['WT · T6', '1'],
      ['WT · T0', '1'],
    ]);
  });

  it('gives each analysis its own table when they group the study differently, named after them', async () => {
    datasets = withSecondSheet();
    sheetRows['samples-2'] = GENOTYPE_ROWS;
    analysisOverridesById = {
      a2: {
        status: SelfServiceAnalysisStatus.DONE,
        samples_dataset_id: 'samples-2',
        params: { ...BASE_PARAMS, condition_column: 'genotype' },
      },
    };
    renderPanels();
    const panel = await open('Samples and design');
    const first = await panel.findByRole('table', { name: 'Sample groups, First run' });
    const second = await panel.findByRole('table', { name: 'Sample groups, Second run' });
    await waitFor(() => expect(groupRows(first)).toHaveLength(2));
    await waitFor(() => expect(groupRows(second)).toHaveLength(2));
    expect(groupRows(first).map(([group]) => group)).toEqual(['KO', 'WT']);
    expect(groupRows(second).map(([group]) => group)).toEqual(['KO', 'WT']);
    // Les deux tables sont dans le volet « Groups », chacune sous le nom de son analyse.
    expect(panel.getByRole('heading', { name: 'First run' })).toBeInTheDocument();
    expect(panel.getByRole('heading', { name: 'Second run' })).toBeInTheDocument();
  });

  // `condition_column` is `null` when the run left the column to the sheet, and the sheet's own
  // `condition` when it named it: both read the same column, so they are one table.
  it('gives one table to an analysis that names the condition column and one that leaves it out', async () => {
    analysisOverridesById = {
      a1: { params: { ...BASE_PARAMS, condition_column: null } },
      a2: {
        status: SelfServiceAnalysisStatus.DONE,
        params: { ...BASE_PARAMS, condition_column: 'condition' },
      },
    };
    renderPanels();
    const panel = await open('Samples and design');
    const table = await panel.findByRole('table', { name: 'Sample groups' });
    await waitFor(() => expect(groupRows(table)).toHaveLength(2));
    expect(panel.getAllByRole('table', { name: /^Sample groups/ })).toHaveLength(1);
    expect(
      mockApi.post.mock.calls.filter(([url]) => url === '/datasets/samples-1/query')
    ).toHaveLength(1);
  });

  it('reads the mapped condition column of the sheet as the one a run that names none uses', async () => {
    datasets = DATASETS.map((d) =>
      d.id === 'samples-1' ? { ...d, column_mapping: { condition: 'Genotype' } } : d
    );
    analysisOverridesById = {
      a1: { params: { ...BASE_PARAMS, condition_column: null } },
      a2: {
        status: SelfServiceAnalysisStatus.DONE,
        params: { ...BASE_PARAMS, condition_column: 'genotype' },
      },
    };
    renderPanels();
    const panel = await open('Samples and design');
    await panel.findByRole('table', { name: 'Sample groups' });
    expect(panel.getAllByRole('table', { name: /^Sample groups/ })).toHaveLength(1);
  });

  it('still gives two tables to two analyses that name different condition columns', async () => {
    sheetRows['samples-1'] = SAMPLE_ROWS.map((row, i) => ({ ...row, genotype: i < 2 ? 'a' : 'b' }));
    analysisOverridesById = {
      a1: { params: { ...BASE_PARAMS, condition_column: null } },
      a2: {
        status: SelfServiceAnalysisStatus.DONE,
        params: { ...BASE_PARAMS, condition_column: 'genotype' },
      },
    };
    renderPanels();
    const panel = await open('Samples and design');
    await panel.findByRole('table', { name: 'Sample groups, First run' });
    expect(panel.getByRole('table', { name: 'Sample groups, Second run' })).toBeInTheDocument();
  });

  it('gives one table to analyses that group the study the same way', async () => {
    analysisOverridesById = { a2: { status: SelfServiceAnalysisStatus.DONE } };
    renderPanels();
    const panel = await open('Samples and design');
    const table = await panel.findByRole('table', { name: 'Sample groups' });
    await waitFor(() => expect(groupRows(table)).toHaveLength(2));
    expect(panel.getAllByRole('table', { name: /^Sample groups/ })).toHaveLength(1);
    // Une seule lecture de la feuille, pour les deux analyses.
    expect(
      mockApi.post.mock.calls.filter(([url]) => url === '/datasets/samples-1/query')
    ).toHaveLength(1);
  });
});

describe('StudyPanels — Method and quality', () => {
  it('gives the parameters and the quality of each ready analysis, one block each', async () => {
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    expect(within(block).getByText('DEA method')).toBeInTheDocument();
    expect(within(block).getByText('deseq2')).toBeInTheDocument();
    await waitFor(() => expect(within(block).getByText(/5 of 6 samples passed QC/)).toBeInTheDocument());
    // Une analyse en cours n'a ni paramètres retenus ni qualité à montrer ici.
    expect(panel.queryByRole('region', { name: 'Second run' })).not.toBeInTheDocument();
  });

  it('offers Reprocess DEG once per DEG dataset, and reprocesses only that one (R64)', async () => {
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const first = await panel.findByRole('button', { name: 'Reprocess DEG, DEG KO vs WT' });
    const second = panel.getByRole('button', { name: 'Reprocess DEG, Uploaded DEG' });
    // Le jeu d'une analyse est rangé dans son bloc.
    expect(within(panel.getByRole('region', { name: 'First run' })).getByRole('button', {
      name: 'Reprocess DEG, DEG KO vs WT',
    })).toBe(first);

    await user.click(second);
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/deg-2/reprocess');
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/deg-1/reprocess');
    await waitFor(() =>
      expect(panel.getByRole('button', { name: 'Reprocessing…, Uploaded DEG' })).toBeDisabled()
    );
    expect(first).toBeEnabled();
  });
});

describe('StudyPanels — Saved genes (R63)', () => {
  it('holds the bookmarks, the gene lists and the custom gene sets of the study', async () => {
    renderPanels();
    await open('Saved genes');
    expect(propsOf('bookmarks')).toEqual({ projectId: 'p1' });
    expect(propsOf('gene-lists')).toEqual({ projectId: 'p1' });
    expect(propsOf('custom-gene-sets')).toEqual({ projectId: 'p1' });
  });

  it('locks the custom gene sets on the lock rule of the reading, not on the raw profile flag', async () => {
    // Le drapeau du profil seul ouvrirait (`useScientificModule`) : c'est `useModuleAccess` qui décide.
    mockProfile = { id: 'u1', role: 'USER', has_scientific_module: true };
    mockAccess = { ...ALL_ACCESS, science: false };
    renderPanels();
    const panel = await open('Saved genes');
    expect(screen.queryByTestId('custom-gene-sets')).not.toBeInTheDocument();
    expect(panel.getByText(/Scientific tools add-on/)).toBeInTheDocument();
  });

  // Une seule règle de verrou, celle de la lecture et de DEG patterns : le rôle passe outre.
  it('opens the custom gene sets to an ADMIN without the profile flag (R74)', async () => {
    mockAccess = null;
    mockProfile = { id: 'u1', role: 'ADMIN', has_scientific_module: false };
    renderPanels();
    await open('Saved genes');
    expect(await screen.findByTestId('custom-gene-sets')).toBeInTheDocument();
  });

  it('locks the custom gene sets for a plain user without the profile flag (R74)', async () => {
    mockAccess = null;
    mockProfile = { id: 'u1', role: 'USER', has_scientific_module: false };
    renderPanels();
    const panel = await open('Saved genes');
    expect(await panel.findByText(/Scientific tools add-on/)).toBeInTheDocument();
    expect(screen.queryByTestId('custom-gene-sets')).not.toBeInTheDocument();
  });
});

describe('StudyPanels — People and activity (R63)', () => {
  it('shows the members to the owner, and the history', async () => {
    renderPanels();
    const panel = await open('People and activity');
    expect(await panel.findByText('reader@example.com')).toBeInTheDocument();
    expect(panel.getByRole('heading', { name: 'Members' })).toBeInTheDocument();
    expect(propsOf('project-history')).toEqual({ projectId: 'p1' });
  });

  it('keeps the members to the owner, as the ⋯ menu did', async () => {
    ownerId = 'u2';
    renderPanels();
    // Les actions de retraitement suivent le résumé : quand elles sont là, il est arrivé, et la
    // page sait que l'utilisateur n'est pas propriétaire.
    const method = await open('Method and quality');
    await method.findByRole('button', { name: 'Reprocess DEG, Uploaded DEG' });
    const panel = await open('People and activity');
    expect(panel.getByTestId('project-history')).toBeInTheDocument();
    expect(panel.queryByRole('heading', { name: 'Members' })).not.toBeInTheDocument();
    expect(panel.queryByText('reader@example.com')).not.toBeInTheDocument();
  });
});

describe('StudyPanels — deleting an analysis (R68)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('deletes a ready analysis from its block, after confirmation', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.delete.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(within(block).getByRole('button', { name: 'Delete analysis, First run' }));
    // R83 : le serveur n'ôte que l'enregistrement de l'analyse ; la confirmation le dit.
    expect(confirm).toHaveBeenCalledWith(
      'Delete analysis "First run"? Its comparisons and result files stay in the study.'
    );
    expect(mockApi.delete).toHaveBeenCalledWith('/analyses/a1');
  });

  it('deletes nothing when the confirmation is declined', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(within(block).getByRole('button', { name: 'Delete analysis, First run' }));
    expect(mockApi.delete).not.toHaveBeenCalled();
  });

  it('is offered to whoever launched the analysis, even without owning the study', async () => {
    ownerId = 'u2';
    renderPanels();
    const panel = await open('Method and quality');
    await panel.findByRole('button', { name: 'Reprocess DEG, Uploaded DEG' });
    expect(panel.getByRole('button', { name: 'Delete analysis, First run' })).toBeInTheDocument();
  });

  it('is absent for someone who neither launched the analysis nor owns the study', async () => {
    ownerId = 'u2';
    launcherId = 'u9';
    renderPanels();
    const panel = await open('Method and quality');
    // Le résumé est arrivé quand les actions de retraitement sont là.
    await panel.findByRole('button', { name: 'Reprocess DEG, Uploaded DEG' });
    expect(panel.getByRole('region', { name: 'First run' })).toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /Delete analysis/ })).not.toBeInTheDocument();
  });
});

describe('StudyPanels — results of a deleted analysis (R83)', () => {
  afterEach(() => jest.restoreAllMocks());

  /** Un jeu DEG tel que le pipeline l'écrit : le nom du jeu égale celui de sa comparaison. */
  const pipelineDeg = (id: string, comparisonName: string, analysisId: string) =>
    dataset({
      id,
      name: comparisonName,
      type: DatasetType.DEG,
      dataset_metadata: { analysis_id: analysisId, comparison_name: comparisonName },
    });
  const summaryOf = (name: string, datasetId: string): ComparisonSummary => ({
    name,
    deg_up: 1,
    deg_down: 1,
    deg_total: 2,
    has_enrichment: false,
    dataset_id: datasetId,
    dataset_type: 'SINGLE',
  });

  /** Une étude dont une ancienne analyse (`a0`) n'existe plus : ses jeux et comparaisons restent. */
  function withDeletedRun() {
    datasets = [...DATASETS, pipelineDeg('deg-old', 'Old_vs_WT', 'a0')];
    comparisons = [...COMPARISONS, summaryOf('Old_vs_WT', 'deg-old')];
  }

  it("groups the DEG files of an analysis that no longer exists apart, under their own title", async () => {
    withDeletedRun();
    renderPanels();
    const panel = await open('Method and quality');

    const deleted = await panel.findByRole('region', { name: 'From a deleted analysis' });
    expect(
      within(deleted).getByRole('button', { name: 'Reprocess DEG, Old_vs_WT' })
    ).toBeInTheDocument();
    expect(within(deleted).getByText(/analysis was deleted/)).toBeInTheDocument();
    expect(within(deleted).queryByRole('button', { name: /Uploaded DEG/ })).not.toBeInTheDocument();
  });

  it('keeps "Other results" for the files that never belonged to an analysis', async () => {
    withDeletedRun();
    renderPanels();
    const panel = await open('Method and quality');

    const others = await panel.findByRole('region', { name: 'Other results' });
    expect(within(others).getByText(/outside an analysis/)).toBeInTheDocument();
    expect(within(others).getByRole('button', { name: 'Reprocess DEG, Uploaded DEG' })).toBeInTheDocument();
    // Le fichier d'une analyse supprimée n'a pas été « ajouté hors de toute analyse ».
    expect(within(others).queryByRole('button', { name: /Old_vs_WT/ })).not.toBeInTheDocument();
  });

  it('has no such group while every DEG file belongs to a live analysis', async () => {
    renderPanels();
    const panel = await open('Method and quality');
    await panel.findByRole('button', { name: 'Reprocess DEG, Uploaded DEG' });

    expect(panel.queryByRole('region', { name: 'From a deleted analysis' })).not.toBeInTheDocument();
  });

  it('does not call a file deleted before the list of analyses has arrived', async () => {
    withDeletedRun();
    let release: (value?: unknown) => void = () => {};
    analysesRequest = new Promise((resolve) => {
      release = resolve;
    });
    renderPanels();
    const panel = await open('Method and quality');
    await panel.findByRole('button', { name: 'Reprocess DEG, Old_vs_WT' });

    expect(panel.queryByRole('region', { name: 'From a deleted analysis' })).not.toBeInTheDocument();

    release();
    expect(await panel.findByRole('region', { name: 'From a deleted analysis' })).toBeInTheDocument();
  });

  it('does not call a file deleted when the list of analyses cannot be read', async () => {
    withDeletedRun();
    analysesFail = true;
    renderPanels();
    const panel = await open('Method and quality');
    await panel.findByRole('button', { name: 'Reprocess DEG, Old_vs_WT' });
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/analyses', expect.anything()));

    expect(panel.queryByRole('region', { name: 'From a deleted analysis' })).not.toBeInTheDocument();
  });

  it('does not call the files of a live analysis that is not ready deleted', async () => {
    // `a2` est en cours : elle existe, ses fichiers ne viennent pas d'une analyse supprimée.
    datasets = [...DATASETS, pipelineDeg('deg-running', 'Run_vs_WT', 'a2')];
    comparisons = [...COMPARISONS, summaryOf('Run_vs_WT', 'deg-running')];
    renderPanels();
    const panel = await open('Method and quality');
    await panel.findByRole('button', { name: 'Reprocess DEG, Run_vs_WT' });

    expect(panel.queryByRole('region', { name: 'From a deleted analysis' })).not.toBeInTheDocument();
  });

  it('moves the DEG files of an analysis out of its block once it is deleted, and keeps them', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.delete.mockImplementation(async (url: string) => {
      deletedAnalyses.add(url.split('/').pop() as string);
      return { data: {} };
    });
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    expect(within(block).getByRole('button', { name: 'Reprocess DEG, DEG KO vs WT' })).toBeInTheDocument();

    await user.click(within(block).getByRole('button', { name: 'Delete analysis, First run' }));

    // Le bloc de l'analyse disparaît ; ses fichiers restent, sous leur vrai titre.
    await waitFor(() => expect(panel.queryByRole('region', { name: 'First run' })).not.toBeInTheDocument());
    const deleted = await panel.findByRole('region', { name: 'From a deleted analysis' });
    expect(within(deleted).getByRole('button', { name: 'Reprocess DEG, DEG KO vs WT' })).toBeInTheDocument();
    const others = panel.getByRole('region', { name: 'Other results' });
    expect(within(others).queryByRole('button', { name: /DEG KO vs WT/ })).not.toBeInTheDocument();
    expect(within(others).getByRole('button', { name: 'Reprocess DEG, Uploaded DEG' })).toBeInTheDocument();
  });
});

describe('StudyPanels — sample correlation', () => {
  it('offers the correlation of an analysis with a ready VST, and reads nothing until asked', async () => {
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });

    expect(within(block).getByText('Sample correlation')).toBeInTheDocument();
    expect(
      within(block).getByText(
        'Spearman correlation between samples over the 14,000 genes of the normalized (VST) matrix.'
      )
    ).toBeInTheDocument();
    expect(within(block).getByRole('button', { name: 'Compute sample correlation' })).toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/vst-1/query', expect.anything());
  });

  it('reads the VST once asked', async () => {
    sheetRows['vst-1'] = [
      { gene_id: 'G1', s1: 1, s2: 2, s3: 9 },
      { gene_id: 'G2', s1: 2, s2: 1, s3: 8 },
      { gene_id: 'G3', s1: 3, s2: 3, s3: 7 },
    ];
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(within(block).getByRole('button', { name: 'Compute sample correlation' }));

    expect(
      await within(block).findByText(/^Spearman correlation between the 3 samples over 3 genes/)
    ).toBeInTheDocument();
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/vst-1/query', { limit: 100_000 });
  });

  it('does not bring a VST too large for the browser, and says why', async () => {
    datasets = DATASETS.map((d) =>
      d.id === 'vst-1'
        ? {
            ...d,
            dataset_metadata: {
              ...d.dataset_metadata,
              qc_report: { ...QC_REPORT, genes_after_filter: 25000, samples_passed: 60 },
            },
          }
        : d
    );
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    expect(
      within(block).getByText('Too large to compute here: 25,000 genes over 60 samples.')
    ).toBeInTheDocument();
    expect(within(block).queryByRole('button', { name: 'Compute sample correlation' })).toBeNull();
  });

  it('is not shown for an analysis whose VST is not ready', async () => {
    datasets = DATASETS.map((d) => (d.id === 'vst-1' ? { ...d, status: DatasetStatus.PROCESSING } : d));
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    expect(within(block).queryByText('Sample correlation')).not.toBeInTheDocument();
  });
});

describe('StudyPanels — DEG patterns (R69)', () => {
  it('opens DEG patterns for a ready analysis, on its VST, with the inputs of the analysis page', async () => {
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(await within(block).findByRole('button', { name: 'DEG patterns' }));

    const dialog = screen.getByRole('dialog', { name: 'DEG patterns, First run' });
    await waitFor(() =>
      expect(propsOf('deg-patterns').sampleConditionMap).toEqual({
        s1: 'KO',
        s2: 'KO',
        s3: 'WT',
        s4: 'WT',
        s5: 'WT',
      })
    );
    expect(within(dialog).getByTestId('deg-patterns')).toBeInTheDocument();
    expect(propsOf('deg-patterns')).toMatchObject({
      matrixDatasetId: 'vst-1',
      degSources: [{ dataset_id: 'deg-1', comparison_name: 'KO_vs_WT' }],
      label: 'First run',
    });
  });

  it('runs DEG patterns on the expression matrix while the VST is not ready', async () => {
    datasets = DATASETS.map((d) => (d.id === 'vst-1' ? { ...d, status: DatasetStatus.PROCESSING } : d));
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(await within(block).findByRole('button', { name: 'DEG patterns' }));

    await waitFor(() => expect(propsOf('deg-patterns').matrixDatasetId).toBe('matrix-1'));
  });

  it('runs DEG patterns on the VST of an analysis that names no expression matrix', async () => {
    analysisOverrides = { matrix_dataset_id: null };
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(await within(block).findByRole('button', { name: 'DEG patterns' }));

    await waitFor(() => expect(propsOf('deg-patterns').matrixDatasetId).toBe('vst-1'));
  });

  it('gives DEG patterns the condition column of the analysis', async () => {
    sheetRows['samples-1'] = GENOTYPE_ROWS;
    analysisOverrides = { params: { ...ANALYSES[0].params, condition_column: 'genotype' } };
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(await within(block).findByRole('button', { name: 'DEG patterns' }));

    await waitFor(() =>
      expect(propsOf('deg-patterns').sampleConditionMap).toEqual({ s1: 'KO', s2: 'KO', s3: 'WT' })
    );
  });

  it('gives DEG patterns the cells of a multi-factor analysis, without reading the sheet', async () => {
    datasets = DATASETS.map((d) =>
      d.id === 'vst-1'
        ? { ...d, dataset_metadata: { ...d.dataset_metadata, sample_cells: CELLS } }
        : d
    );
    analysisOverrides = { params: { ...ANALYSES[0].params, design_spec: DESIGN_SPEC } };
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    await user.click(await within(block).findByRole('button', { name: 'DEG patterns' }));

    await waitFor(() => expect(propsOf('deg-patterns').sampleConditionMap).toEqual(CELLS));
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything());
  });

  it('prints the model the run recorded in the Design block of a multi-factor analysis', async () => {
    datasets = DATASETS.map((d) =>
      d.id === 'deg-1'
        ? {
            ...d,
            dataset_metadata: {
              ...d.dataset_metadata,
              design_used: '~ batch + genotype × time',
              residual_df: 6,
            },
          }
        : d
    );
    analysisOverrides = { params: { ...ANALYSES[0].params, design_spec: DESIGN_SPEC } };
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    const design = within(block).getByRole('region', { name: 'Design' });
    expect(within(design).getByText('Model: ~ batch + genotype × time · 6 residual df')).toBeInTheDocument();
  });

  it('builds the model from the design when its datasets recorded none', async () => {
    analysisOverrides = { params: { ...ANALYSES[0].params, design_spec: DESIGN_SPEC } };
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    const design = within(block).getByRole('region', { name: 'Design' });
    expect(within(design).getByText('Model: ~ genotype × time')).toBeInTheDocument();
  });

  it('locks DEG patterns without the scientific module, mounting and fetching nothing', async () => {
    mockAccess = { ...ALL_ACCESS, science: false };
    const user = userEvent.setup();
    renderPanels();
    const panel = await open('Method and quality');
    const block = await panel.findByRole('region', { name: 'First run' });
    const action = await within(block).findByRole('button', { name: 'DEG patterns, not in your plan' });
    expect(action.querySelector('svg')).not.toBeNull();
    expect(within(action).getByText(', not in your plan')).toHaveClass('sr-only');

    await user.click(action);
    const dialog = screen.getByRole('dialog', { name: 'DEG patterns, First run' });
    expect(
      within(dialog).getByRole('heading', { name: 'DEG patterns need the scientific module' })
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ask for access' })).toBeInTheDocument();
    expect(screen.queryByTestId('deg-patterns')).not.toBeInTheDocument();
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything());
  });

  it('is not offered to an analysis with neither an expression matrix nor a VST', async () => {
    analysisOverrides = { matrix_dataset_id: null, intermediate_dataset_ids: {} };
    datasets = DATASETS.filter((d) => d.id !== 'vst-1');
    renderPanels();
    const panel = await open('Method and quality');
    await panel.findByRole('button', { name: 'Reprocess DEG, DEG KO vs WT' });
    expect(panel.queryByRole('button', { name: /DEG patterns/ })).not.toBeInTheDocument();
  });
});
