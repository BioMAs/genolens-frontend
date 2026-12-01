/**
 * La table des comparaisons de l'étude : une ligne par comparaison, cocher deux pour comparer.
 *
 * Les hooks sont réels ; seul `api` est simulé, routé par URL. Ce qu'on vérifie : le lien de
 * chaque ligne (la lecture, épinglée à son jeu), la barre de sélection et son bouton `Compare`,
 * les comptes (ceux de l'ingestion aux seuils par défaut, recomptés dans le nuage du volcano
 * sinon), le processus en tête et les réplicats.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StudyComparisonsTable from '@/components/study/StudyComparisonsTable';
import type { ComparisonSummary } from '@/hooks/useProjectData';
import api from '@/utils/api';
import { DEFAULT_THRESHOLDS, type VolcanoPoint, type VolcanoThresholds } from '@/utils/volcano';
import {
  DatasetStatus,
  DatasetType,
  SelfServiceAnalysisStatus,
  type Dataset,
  type SelfServiceAnalysis,
} from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

const SPACED = 'UVB 24 h + active vs UVB/2';

const comparisons: ComparisonSummary[] = [
  {
    name: 'KO_vs_WT',
    deg_up: 1200,
    deg_down: 80,
    deg_total: 1280,
    has_enrichment: true,
    dataset_id: 'deg-1',
    dataset_type: 'SINGLE',
  },
  {
    name: SPACED,
    deg_up: 30,
    deg_down: 10,
    deg_total: 40,
    has_enrichment: false,
    dataset_id: 'deg-2',
    dataset_type: 'GLOBAL',
  },
];

function dataset(partial: Partial<Dataset> & Pick<Dataset, 'id' | 'type'>): Dataset {
  return {
    project_id: 'p1',
    name: partial.id,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    ...partial,
  } as Dataset;
}

/** Une analyse de l'étude : seuls son identifiant, son nom et son état comptent ici. */
function analysisNamed(id: string, name: string): SelfServiceAnalysis {
  return {
    id,
    project_id: 'p1',
    name,
    status: SelfServiceAnalysisStatus.DONE,
    user_id: 'u1',
    result_dataset_ids: [],
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  } as unknown as SelfServiceAnalysis;
}

/** Les analyses que `/analyses` sert ; `null` : la requête n'aboutit pas. */
let analyses: SelfServiceAnalysis[] | null;

const DATASETS: Dataset[] = [
  dataset({ id: 'samples-1', type: DatasetType.METADATA_SAMPLE }),
  dataset({
    id: 'enr-1',
    type: DatasetType.ENRICHMENT,
    dataset_metadata: { comparison_name: 'KO_vs_WT' },
  }),
  dataset({ id: 'deg-1', type: DatasetType.DEG, dataset_metadata: { comparison_name: 'KO_vs_WT' } }),
  dataset({ id: 'deg-2', type: DatasetType.DEG }),
];

const SAMPLE_ROWS = [
  { sample_id: 's1', condition: 'KO' },
  { sample_id: 's2', condition: 'KO' },
  { sample_id: 's3', condition: 'KO' },
  { sample_id: 's4', condition: 'WT' },
  { sample_id: 's5', condition: 'WT' },
];

/** La feuille d'une analyse : l'étude en a une autre, listée avant elle, qui ne sait pas `genotype`. */
const SECOND_SHEET_ROWS = [
  { sample_id: 'g1', condition: 'x', genotype: 'KO' },
  { sample_id: 'g2', condition: 'x', genotype: 'KO' },
  { sample_id: 'g3', condition: 'x', genotype: 'WT' },
];

const point = (gene: string, x: number, padj: number): VolcanoPoint => ({
  gene,
  x,
  y: -Math.log10(padj),
  padj,
  is_significant: true,
});

/** Au seuil resserré (padj < 0,01, |log2FC| > 1) : deux up et un down passent. */
const KO_CLOUD = [
  point('A', 2, 0.001),
  point('B', 1.5, 0.005),
  point('C', -3, 0.0001),
  point('D', 0.8, 0.001),
  point('E', 2, 0.03),
];
const SPACED_CLOUD = [point('F', -2, 0.001), point('G', 0.7, 0.04)];

function routeApi(datasets: Dataset[] = DATASETS) {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/datasets/project/p1') return { data: datasets };
    if (url === '/analyses') {
      if (!analyses) throw new Error('analyses unavailable');
      return { data: { items: analyses, total: analyses.length } };
    }
    if (url === '/datasets/enr-1/enrichment-pathways/KO_vs_WT') {
      return {
        data: {
          pathways: [
            { pathway_id: 'GO:1', pathway_name: 'Inflammatory response', padj: 0.001, regulation: 'UP' },
            { pathway_id: 'GO:2', pathway_name: 'Keratinization', padj: 0.01, regulation: 'DOWN' },
          ],
        },
      };
    }
    if (url === '/datasets/deg-1/volcano-plot/KO_vs_WT') return { data: { points: KO_CLOUD } };
    if (url === `/datasets/deg-2/volcano-plot/${encodeURIComponent(SPACED)}`) {
      return { data: { points: SPACED_CLOUD } };
    }
    throw new Error(`unexpected GET ${url}`);
  });
  mockApi.post.mockImplementation(async (url: string) => {
    if (url === '/datasets/samples-1/query') return { data: { data: SAMPLE_ROWS } };
    if (url === '/datasets/samples-2/query') return { data: { data: SECOND_SHEET_ROWS } };
    throw new Error(`unexpected POST ${url}`);
  });
}

const onCompare = jest.fn();

function renderTable(
  thresholds: VolcanoThresholds = DEFAULT_THRESHOLDS,
  rows: ComparisonSummary[] = comparisons
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StudyComparisonsTable
        projectId="p1"
        comparisons={rows}
        thresholds={thresholds}
        onCompare={onCompare}
      />
    </QueryClientProvider>
  );
}

/** Le texte des cellules de données d'une ligne, dans l'ordre des colonnes. */
function cellsOf(name: string): string[] {
  const row = screen.getByRole('row', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')) });
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '');
}

beforeEach(() => {
  jest.clearAllMocks();
  analyses = [];
  routeApi();
});

describe('StudyComparisonsTable — the rows', () => {
  it('has the columns of the brief', () => {
    renderTable();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual([
      'Select',
      'Comparison',
      'Up',
      'Down',
      'Share up and down',
      'Leading process',
      'Replicates',
    ]);
  });

  it('links each comparison to its reading, pinned to its own dataset', () => {
    renderTable();
    expect(screen.getByRole('link', { name: 'KO_vs_WT' })).toHaveAttribute(
      'href',
      '/projects/p1/comparisons/KO_vs_WT?datasetId=deg-1'
    );
    expect(screen.getByRole('link', { name: SPACED })).toHaveAttribute(
      'href',
      `/projects/p1/comparisons/${encodeURIComponent(SPACED)}?datasetId=deg-2`
    );
  });

  it('names the leading process and the replicates on each side', async () => {
    renderTable();
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('Inflammatory response'));
    expect(cellsOf('KO_vs_WT')).toContain('3 vs 2');
    // Pas de fichier d'enrichissement, pas de conditions qui se lisent dans le nom.
    expect(cellsOf(SPACED)).toContain('None');
  });
});

describe('StudyComparisonsTable — replicates from the contrast metadata', () => {
  /** Le `contrast` d'un jeu DEG : seuls les effectifs et les étiquettes comptent ici. */
  const contrastOfSizes = (n_test: number, n_ref: number) => ({
    kind: 'pairwise',
    test: { treatment: 'expo', time: 'T6' },
    reference: { treatment: 'ctrl', time: 'T6' },
    label: 'expo vs ctrl at T6',
    test_label: 'expo',
    reference_label: 'ctrl',
    test_samples: Array.from({ length: n_test }, (_, i) => `t${i}`),
    reference_samples: Array.from({ length: n_ref }, (_, i) => `r${i}`),
    n_test,
    n_ref,
  });

  const withContrast = (id: string, contrast: Record<string, unknown> | undefined) =>
    DATASETS.map((d) =>
      d.id === id ? { ...d, dataset_metadata: { ...d.dataset_metadata, contrast } } : d
    );

  it('replicates from contrast metadata', async () => {
    // Le nom (`UVB 24 h + active vs UVB/2`) ne se lit pas `A_vs_B` : sans métadonnée, « — ».
    routeApi(withContrast('deg-2', contrastOfSizes(3, 4)));
    renderTable();
    await waitFor(() => expect(cellsOf(SPACED)).toContain('3 vs 4'));
  });

  it('reads the sizes in the metadata before the sheet', async () => {
    // La feuille dit 3 KO contre 2 WT ; le contraste, qui sait quels échantillons il a vraiment
    // comparés (une cellule d'un plan à plusieurs facteurs n'est pas une condition de la feuille),
    // dit 5 contre 6.
    routeApi(withContrast('deg-1', contrastOfSizes(5, 6)));
    renderTable();
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('Inflammatory response'));
    expect(cellsOf('KO_vs_WT')).toContain('5 vs 6');
    expect(cellsOf('KO_vs_WT')).not.toContain('3 vs 2');
  });

  it('reads the name when a side of the contrast has no sample', async () => {
    routeApi(withContrast('deg-1', contrastOfSizes(0, 6)));
    renderTable();
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('Inflammatory response'));
    expect(cellsOf('KO_vs_WT')).toContain('3 vs 2');
  });

  it('reads the name for an analysis with no contrast metadata, as before', async () => {
    routeApi(withContrast('deg-1', undefined));
    renderTable();
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('3 vs 2'));
    expect(cellsOf(SPACED)).toContain('—');
  });
});

describe("StudyComparisonsTable — the sheet and the column of each row's analysis", () => {
  const ROW: ComparisonSummary = {
    name: 'KO_vs_WT',
    deg_up: 1,
    deg_down: 1,
    deg_total: 2,
    has_enrichment: false,
    dataset_id: 'deg-own',
    dataset_type: 'SINGLE',
  };
  const ownAnalysis = (overrides: Record<string, unknown>): SelfServiceAnalysis =>
    ({
      ...analysisNamed('a-own', 'Own run'),
      samples_dataset_id: 'samples-2',
      params: { condition_column: 'genotype' },
      intermediate_dataset_ids: {},
      ...overrides,
    }) as SelfServiceAnalysis;
  const studyDatasets = (degMetadata: Record<string, unknown>, extra: Dataset[] = []) => [
    dataset({ id: 'samples-1', type: DatasetType.METADATA_SAMPLE }),
    dataset({ id: 'samples-2', type: DatasetType.METADATA_SAMPLE }),
    dataset({
      id: 'deg-own',
      type: DatasetType.DEG,
      dataset_metadata: { analysis_id: 'a-own', comparison_name: 'KO_vs_WT', ...degMetadata },
    }),
    ...extra,
  ];

  it("counts the replicates of an old analysis in its own sheet, by its own column", async () => {
    analyses = [ownAnalysis({})];
    routeApi(studyDatasets({}));
    renderTable(DEFAULT_THRESHOLDS, [ROW]);

    // La première feuille de l'étude ne connaît pas `KO` ; celle de l'analyse en a deux contre un.
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('2 vs 1'));
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/samples-2/query', { limit: 5000 });
  });

  describe('how often the sheet is read', () => {
    const NAMES = ['KO_vs_WT', 'A_vs_B', 'C_vs_D'];
    const rows = NAMES.map((name, i) => ({ ...ROW, name, dataset_id: `deg-own-${i}` }));
    const sizes = { n_test: 2, n_ref: 3 };
    const contrastWith = (name: string) => ({
      kind: 'pairwise',
      test: { treatment: name },
      reference: { treatment: 'ctrl' },
      label: `${name} vs ctrl`,
      test_label: name,
      reference_label: 'ctrl',
      test_samples: ['g1', 'g2'],
      reference_samples: ['g3', 'g4', 'g5'],
      ...sizes,
    });
    const datasetsOf = (withContrast: boolean) => [
      dataset({ id: 'samples-1', type: DatasetType.METADATA_SAMPLE }),
      dataset({ id: 'samples-2', type: DatasetType.METADATA_SAMPLE }),
      ...NAMES.map((name, i) =>
        dataset({
          id: `deg-own-${i}`,
          type: DatasetType.DEG,
          dataset_metadata: {
            analysis_id: 'a-own',
            comparison_name: name,
            ...(withContrast ? { contrast: contrastWith(name) } : {}),
          },
        })
      ),
    ];
    const sheetReads = () => mockApi.post.mock.calls.filter(([url]) => /\/query$/.test(url));

    it('reads the sheet once for any number of rows of one analysis', async () => {
      analyses = [ownAnalysis({})];
      routeApi(datasetsOf(false));
      renderTable(DEFAULT_THRESHOLDS, rows);

      // `A_vs_B` and `C_vs_D` name no condition of the sheet: only `KO_vs_WT` has replicates.
      await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('2 vs 1'));
      expect(sheetReads()).toHaveLength(1);
      expect(sheetReads()[0][0]).toBe('/datasets/samples-2/query');
    });

    it('reads no sheet when every row has a contrast that counts both sides', async () => {
      analyses = [ownAnalysis({})];
      routeApi(datasetsOf(true));
      renderTable(DEFAULT_THRESHOLDS, rows);

      for (const name of NAMES) await waitFor(() => expect(cellsOf(name)).toContain('2 vs 3'));
      expect(sheetReads()).toEqual([]);
    });

    it('reads the sheet for the rows that have no contrast, and only once', async () => {
      analyses = [ownAnalysis({})];
      // Two rows have a contrast, the third (an older run) does not.
      routeApi(datasetsOf(true).map((d) =>
        d.id === 'deg-own-2' ? { ...d, dataset_metadata: { analysis_id: 'a-own', comparison_name: 'C_vs_D' } } : d
      ));
      renderTable(DEFAULT_THRESHOLDS, rows);

      await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('2 vs 3'));
      await waitFor(() => expect(sheetReads()).toHaveLength(1));
    });
  });

  it("keeps the study's first sheet for a row whose analysis is unknown", async () => {
    analyses = [];
    routeApi(studyDatasets({}));
    renderTable(DEFAULT_THRESHOLDS, [ROW]);

    // La feuille 1 : trois KO, deux WT, par `condition`.
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('3 vs 2'));
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/samples-2/query', expect.anything());
  });

  it("reads no sheet for a multi-factor analysis: the cells of its VST stand in for it", async () => {
    analyses = [
      ownAnalysis({
        params: { design_spec: { version: 1, factors: [], contrasts: [] } },
        intermediate_dataset_ids: { vst: 'vst-own' },
      }),
    ];
    const vst = dataset({
      id: 'vst-own',
      type: DatasetType.MATRIX,
      dataset_metadata: { source: 'vst', analysis_id: 'a-own', sample_cells: { g1: 'a', g2: 'b' } },
    });
    // Une comparaison qui ne se lit pas dans son nom, et que seule la métadonnée dit : 1 contre 2.
    routeApi(
      studyDatasets(
        {
          comparison_name: 'expo_vs_ctrl_at_T6',
          contrast: {
            kind: 'pairwise',
            test: { treatment: 'expo' },
            reference: { treatment: 'ctrl' },
            label: 'expo vs ctrl',
            test_label: 'expo',
            reference_label: 'ctrl',
            test_samples: ['g1'],
            reference_samples: ['g2', 'g3'],
            n_test: 1,
            n_ref: 2,
          },
        },
        [vst]
      )
    );
    renderTable(DEFAULT_THRESHOLDS, [{ ...ROW, name: 'expo_vs_ctrl_at_T6' }]);

    await waitFor(() => expect(cellsOf('expo_vs_ctrl_at_T6')).toContain('1 vs 2'));
    // Ni sa feuille, ni la première de l'étude (pas même le temps que la liste des analyses arrive).
    expect(mockApi.post).not.toHaveBeenCalled();
  });
});

describe('StudyComparisonsTable — the counts', () => {
  // R76 : la lecture recompte toujours le nuage ; la table aussi, seuils par défaut compris. Les
  // comptes de l'ingestion (`deg_up` 1 200) peuvent ne pas avoir appliqué padj ni log2FC.
  it('counts every row from its volcano cloud at the default thresholds too, not from ingestion', async () => {
    renderTable();
    await waitFor(() => expect(cellsOf('KO_vs_WT').slice(1, 3)).toEqual(['4', '1']));
    await waitFor(() => expect(cellsOf(SPACED).slice(1, 3)).toEqual(['1', '1']));
    expect(mockApi.get).toHaveBeenCalledWith('/datasets/deg-1/volcano-plot/KO_vs_WT', expect.anything());
  });

  it('shows a placeholder while a cloud loads, never the ingestion counts', async () => {
    const pending = new Promise<never>(() => {});
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/datasets/project/p1') return { data: DATASETS };
      if (url.includes('/volcano-plot/')) return pending;
      if (url.includes('/enrichment-pathways/')) return { data: { pathways: [] } };
      throw new Error(`unexpected GET ${url}`);
    });
    renderTable();
    await waitFor(() =>
      expect(mockApi.get).toHaveBeenCalledWith('/datasets/deg-1/volcano-plot/KO_vs_WT', expect.anything())
    );
    const [, up, down, bar] = cellsOf('KO_vs_WT');
    expect(up).toContain('…');
    expect(down).toContain('…');
    expect(bar).toBe('');
    expect(screen.queryByText('1,200')).not.toBeInTheDocument();
    expect(screen.queryByText('80')).not.toBeInTheDocument();
    const row = screen.getByRole('row', { name: /KO_vs_WT/ });
    expect(row.querySelector('.bg-up, .bg-down')).toBeNull();
  });

  it('recounts every comparison in its volcano cloud at tightened thresholds, as the reading does', async () => {
    renderTable({ padj: 0.01, logfc: 1 });
    await waitFor(() => expect(cellsOf('KO_vs_WT').slice(1, 3)).toEqual(['2', '1']));
    await waitFor(() => expect(cellsOf(SPACED).slice(1, 3)).toEqual(['0', '1']));
    expect(mockApi.get).toHaveBeenCalledWith('/datasets/deg-1/volcano-plot/KO_vs_WT', expect.anything());
  });

  it('states the thresholds the counts are taken at', () => {
    renderTable({ padj: 0.01, logfc: 1 });
    expect(screen.getByRole('table')).toHaveAccessibleName(/padj < 0\.01, \|log2FC\| > 1/);
  });

  // The reading counts at the analysis's own thresholds (its fdr, its DEG dataset's min_log2fc):
  // the table must give the same numbers, or it contradicts the page it links to.
  it("counts a row at its analysis's own thresholds at the default study thresholds", async () => {
    analyses = [
      { ...analysisNamed('a1', 'First run'), params: { fdr: 0.01 } } as unknown as SelfServiceAnalysis,
    ];
    routeApi(
      DATASETS.map((d) =>
        d.id === 'deg-1'
          ? { ...d, dataset_metadata: { ...d.dataset_metadata, analysis_id: 'a1', min_log2fc: 1 } }
          : d
      )
    );
    renderTable();
    // D (|log2FC| 0.8) and E (padj 0.03) pass 0.05 / 0.58, not the analysis's 0.01 / 1.
    await waitFor(() => expect(cellsOf('KO_vs_WT').slice(1, 3)).toEqual(['2', '1']));
    // deg-2 records no min_log2fc: the study thresholds, as before.
    await waitFor(() => expect(cellsOf(SPACED).slice(1, 3)).toEqual(['1', '1']));
    expect(screen.getByRole('table')).toHaveAccessibleName(/counted at each analysis's own/);
  });
});

describe('StudyComparisonsTable — ticking to compare', () => {
  it('shows no selection bar before anything is ticked', () => {
    renderTable();
    expect(screen.queryByRole('button', { name: 'Compare' })).not.toBeInTheDocument();
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument();
  });

  it('keeps Compare unavailable with one comparison ticked', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.click(screen.getByRole('checkbox', { name: 'Select KO_vs_WT' }));

    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(screen.getByText('Tick one more to compare')).toBeInTheDocument();
    const compare = screen.getByRole('button', { name: 'Compare' });
    expect(compare).toHaveAttribute('aria-disabled', 'true');

    await user.click(compare);
    expect(onCompare).not.toHaveBeenCalled();
  });

  it('opens Compare at two, and sends the names in the order they were ticked', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.click(screen.getByRole('checkbox', { name: `Select ${SPACED}` }));
    await user.click(screen.getByRole('checkbox', { name: 'Select KO_vs_WT' }));

    expect(screen.getByText('2 selected')).toBeInTheDocument();
    expect(screen.queryByText('Tick one more to compare')).not.toBeInTheDocument();
    const compare = screen.getByRole('button', { name: 'Compare' });
    expect(compare).toHaveAttribute('aria-disabled', 'false');

    await user.click(compare);
    // Le jeu part avec le nom : deux analyses peuvent porter une comparaison du même nom.
    expect(onCompare).toHaveBeenCalledWith([
      { name: SPACED, datasetId: 'deg-2' },
      { name: 'KO_vs_WT', datasetId: 'deg-1' },
    ]);
  });

  it('marks a ticked row as selected by its checkbox, and forgets it when unticked', async () => {
    const user = userEvent.setup();
    renderTable();
    const box = screen.getByRole('checkbox', { name: 'Select KO_vs_WT' });
    await user.click(box);
    expect(box).toBeChecked();
    expect(screen.getByRole('row', { name: /KO_vs_WT/ })).toHaveClass('bg-plum-soft');
    await user.click(box);
    expect(box).not.toBeChecked();
    expect(screen.getByRole('row', { name: /KO_vs_WT/ })).not.toHaveClass('bg-plum-soft');
    expect(screen.queryByRole('button', { name: 'Compare' })).not.toBeInTheDocument();
  });

  // R88 : `aria-selected` n'est pas un état de la ligne d'une table simple ; la case porte déjà la
  // sélection, et un lecteur d'écran lirait deux fois la même chose.
  it('does not put aria-selected on a row of a plain table', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.click(screen.getByRole('checkbox', { name: 'Select KO_vs_WT' }));

    for (const row of screen.getAllByRole('row')) {
      expect(row).not.toHaveAttribute('aria-selected');
    }
  });
});

// R88 : comparer demande deux comparaisons. Une étude qui n'en a qu'une n'offre pas de case, dont
// la barre dirait « Tick one more to compare » sans que personne puisse la satisfaire.
describe('StudyComparisonsTable — a study with fewer than two comparisons (R88)', () => {
  it('shows no select column, no checkbox and no selection bar for one comparison', () => {
    renderTable(DEFAULT_THRESHOLDS, [comparisons[0]]);

    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Comparison',
      'Up',
      'Down',
      'Share up and down',
      'Leading process',
      'Replicates',
    ]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Compare' })).not.toBeInTheDocument();
    expect(screen.queryByText('Tick one more to compare')).not.toBeInTheDocument();
    // La ligne, elle, reste : son lien mène toujours à la lecture.
    expect(screen.getByRole('link', { name: 'KO_vs_WT' })).toHaveAttribute(
      'href',
      '/projects/p1/comparisons/KO_vs_WT?datasetId=deg-1'
    );
  });

  it('brings the select column back with a second comparison', () => {
    const { unmount } = renderTable(DEFAULT_THRESHOLDS, [comparisons[0]]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    unmount();

    renderTable();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });
});

describe('StudyComparisonsTable — rows far below the fold (R70)', () => {
  interface Observed {
    callback: IntersectionObserverCallback;
    options?: IntersectionObserverInit;
    elements: Element[];
  }
  let observed: Observed[];

  /** Un observateur qui ne dit rien tant que le test ne fait pas entrer une ligne à l'écran. */
  class MockIntersectionObserver {
    private entry: Observed;
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.entry = { callback, options, elements: [] };
      observed.push(this.entry);
    }
    observe(element: Element) {
      this.entry.elements.push(element);
    }
    unobserve() {}
    disconnect() {
      this.entry.elements = [];
    }
    takeRecords() {
      return [];
    }
  }

  const rowOf = (name: string) =>
    screen.getByRole('row', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')) });

  /** Fait entrer une ligne dans la marge de l'observateur. */
  function bringIntoView(name: string) {
    const row = rowOf(name);
    act(() => {
      for (const entry of observed.filter((o) => o.elements.includes(row))) {
        entry.callback(
          [{ isIntersecting: true, target: row } as unknown as IntersectionObserverEntry],
          entry as unknown as IntersectionObserver
        );
      }
    });
  }

  beforeEach(() => {
    observed = [];
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver =
      MockIntersectionObserver;
  });

  afterEach(() => {
    delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  });

  it('asks for the leading process of a row only once the row nears the viewport', async () => {
    renderTable();
    await waitFor(() => expect(observed.some((o) => o.elements.includes(rowOf('KO_vs_WT')))).toBe(true));
    // Une marge : la ligne charge un peu avant d'être visible.
    expect(observed[0].options?.rootMargin).toMatch(/px/);
    // Les jeux et la feuille d'échantillons arrivent ; l'enrichissement, lui, attend.
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything()));
    expect(mockApi.get).not.toHaveBeenCalledWith(
      expect.stringContaining('/enrichment-pathways/'),
      expect.anything()
    );

    bringIntoView('KO_vs_WT');
    await waitFor(() => expect(cellsOf('KO_vs_WT')).toContain('Inflammatory response'));
    expect(mockApi.get).toHaveBeenCalledWith(
      '/datasets/enr-1/enrichment-pathways/KO_vs_WT',
      expect.anything()
    );
  });

  it('recounts a row at tightened thresholds only once it nears the viewport', async () => {
    renderTable({ padj: 0.01, logfc: 1 });
    await waitFor(() => expect(observed.some((o) => o.elements.includes(rowOf(SPACED)))).toBe(true));
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything()));
    expect(mockApi.get).not.toHaveBeenCalledWith(
      expect.stringContaining('/volcano-plot/'),
      expect.anything()
    );

    bringIntoView(SPACED);
    await waitFor(() => expect(cellsOf(SPACED).slice(1, 3)).toEqual(['0', '1']));
    // L'autre ligne, toujours hors de vue, n'a rien demandé.
    expect(mockApi.get).not.toHaveBeenCalledWith('/datasets/deg-1/volcano-plot/KO_vs_WT', expect.anything());
  });
});

describe('StudyComparisonsTable — two analyses, one comparison name (R75, R82)', () => {
  // Production-shaped : le pipeline nomme chaque jeu DEG d'après sa comparaison, si bien que le nom
  // du jeu égale celui de la comparaison. Seules les analyses distinguent les deux lignes.
  const TWIN_DATASETS: Dataset[] = [
    dataset({ id: 'samples-1', type: DatasetType.METADATA_SAMPLE }),
    dataset({
      id: 'deg-a',
      name: 'KO_vs_WT',
      type: DatasetType.DEG,
      dataset_metadata: { analysis_id: 'a1', comparison_name: 'KO_vs_WT' },
    }),
    dataset({
      id: 'deg-b',
      name: 'KO_vs_WT',
      type: DatasetType.DEG,
      dataset_metadata: { analysis_id: 'a2', comparison_name: 'KO_vs_WT' },
    }),
    // Le premier fichier d'enrichissement est celui de la seconde analyse : sans portée, les deux
    // lignes le prendraient.
    dataset({
      id: 'enr-b',
      name: 'KO_vs_WT',
      type: DatasetType.ENRICHMENT,
      dataset_metadata: { analysis_id: 'a2', comparison_name: 'KO_vs_WT' },
    }),
    dataset({
      id: 'enr-a',
      name: 'KO_vs_WT',
      type: DatasetType.ENRICHMENT,
      dataset_metadata: { analysis_id: 'a1', comparison_name: 'KO_vs_WT' },
    }),
  ];
  const TWINS: ComparisonSummary[] = [
    { ...comparisons[0], dataset_id: 'deg-a' },
    { ...comparisons[0], dataset_id: 'deg-b' },
  ];

  beforeEach(() => {
    analyses = [analysisNamed('a1', 'First run'), analysisNamed('a2', 'Re-run with new parameters')];
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/datasets/project/p1') return { data: TWIN_DATASETS };
      if (url === '/analyses') {
        if (!analyses) throw new Error('analyses unavailable');
        return { data: { items: analyses, total: analyses.length } };
      }
      if (url.includes('/volcano-plot/')) return { data: { points: KO_CLOUD } };
      const pathway = (name: string) => ({
        data: { pathways: [{ pathway_id: name, pathway_name: name, padj: 0.001, regulation: 'UP' }] },
      });
      if (url === '/datasets/enr-a/enrichment-pathways/KO_vs_WT') return pathway('Inflammatory response');
      if (url === '/datasets/enr-b/enrichment-pathways/KO_vs_WT') return pathway('Keratinization');
      throw new Error(`unexpected GET ${url}`);
    });
  });

  const renderTwins = (rows: ComparisonSummary[] = TWINS) => renderTable(DEFAULT_THRESHOLDS, rows);

  /** Les deux lignes jumelles, dans l'ordre du résumé, une fois les jeux arrivés. */
  async function twinRows() {
    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: 'KO_vs_WT' }).map((a) => a.getAttribute('href'))).toEqual([
        '/projects/p1/analyses/a1/comparisons/KO_vs_WT?datasetId=deg-a',
        '/projects/p1/analyses/a2/comparisons/KO_vs_WT?datasetId=deg-b',
      ])
    );
    return screen
      .getAllByRole('link', { name: 'KO_vs_WT' })
      .map((link) => link.closest('tr') as HTMLElement);
  }

  it('links each row through its own analysis and names its own leading process', async () => {
    renderTwins();
    const [rowA, rowB] = await twinRows();
    await waitFor(() => expect(within(rowA).getByText('Inflammatory response')).toBeInTheDocument());
    await waitFor(() => expect(within(rowB).getByText('Keratinization')).toBeInTheDocument());
  });

  // R82 : le jeu porte le nom de la comparaison, donc rien d'autre ne dit à quelle analyse
  // appartient chaque ligne. La table le dit, à côté du nom.
  it('shows the name of its analysis beside each comparison when the study has several', async () => {
    renderTwins();
    const [rowA, rowB] = await twinRows();

    await waitFor(() => expect(within(rowA).getByText('First run')).toBeInTheDocument());
    expect(within(rowB).getByText('Re-run with new parameters')).toBeInTheDocument();
    // Le lien garde le nom de la comparaison pour seul texte : l'analyse est à côté, pas dedans.
    expect(within(rowA).getByRole('link')).toHaveTextContent(/^KO_vs_WT$/);
    expect(within(rowA).getByRole('rowheader')).toHaveTextContent('KO_vs_WT');
    expect(within(rowA).getByRole('rowheader')).toHaveTextContent('First run');
  });

  it('names the analysis in the accessible name of each checkbox', async () => {
    renderTwins();
    await twinRows();

    expect(await screen.findByRole('checkbox', { name: 'Select KO_vs_WT, First run' })).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Select KO_vs_WT, Re-run with new parameters' })
    ).toBeInTheDocument();
  });

  it('still sends the dataset of each ticked row to Compare', async () => {
    const user = userEvent.setup();
    renderTwins();
    await twinRows();

    await user.click(await screen.findByRole('checkbox', { name: 'Select KO_vs_WT, Re-run with new parameters' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select KO_vs_WT, First run' }));
    await user.click(screen.getByRole('button', { name: 'Compare' }));

    expect(onCompare).toHaveBeenCalledWith([
      { name: 'KO_vs_WT', datasetId: 'deg-b' },
      { name: 'KO_vs_WT', datasetId: 'deg-a' },
    ]);
  });

  it('shows no analysis name when every row comes from the same analysis', async () => {
    analyses = [analysisNamed('a1', 'First run')];
    renderTwins([
      { ...comparisons[0], dataset_id: 'deg-a' },
      { ...comparisons[1], dataset_id: 'deg-a' },
    ]);
    await waitFor(() =>
      expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))[0]).toContain('/analyses/a1/')
    );

    expect(screen.queryByText('First run')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select KO_vs_WT' })).toBeInTheDocument();
  });

  // R83 : supprimer une analyse ne retire que son enregistrement ; ses comparaisons restent dans
  // l'étude. Les lignes de ses jeux le disent, plutôt que de rester sans nom.
  it('labels the rows of a deleted analysis "deleted analysis"', async () => {
    analyses = [analysisNamed('a2', 'Re-run with new parameters')];
    renderTwins();
    const [rowA, rowB] = await twinRows();

    await waitFor(() => expect(within(rowA).getByText('deleted analysis')).toBeInTheDocument());
    expect(within(rowB).getByText('Re-run with new parameters')).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Select KO_vs_WT, deleted analysis' })
    ).toBeInTheDocument();
  });

  it('never calls an analysis deleted before the list of analyses has arrived', async () => {
    let release: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const served = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation(async (url: string) => (url === '/analyses' ? pending : served(url)));
    renderTwins();
    const [rowA] = await twinRows();

    expect(screen.queryByText('deleted analysis')).not.toBeInTheDocument();
    expect(within(rowA).queryByText('First run')).not.toBeInTheDocument();

    release({ data: { items: analyses, total: 2 } });
    await waitFor(() => expect(within(rowA).getByText('First run')).toBeInTheDocument());
  });

  it('does not call an analysis deleted when the list of analyses cannot be read', async () => {
    analyses = null;
    renderTwins();
    await twinRows();
    await waitFor(() =>
      expect(mockApi.get).toHaveBeenCalledWith('/analyses', expect.anything())
    );

    expect(screen.queryByText('deleted analysis')).not.toBeInTheDocument();
    expect(screen.queryByText('First run')).not.toBeInTheDocument();
  });

  it('leaves a row with no analysis unlabelled beside the rows of an analysis', async () => {
    analyses = [analysisNamed('a1', 'First run')];
    const datasets = [
      ...TWIN_DATASETS,
      dataset({ id: 'deg-up', name: 'Uploaded', type: DatasetType.DEG }),
    ];
    const served = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation(async (url: string) =>
      url === '/datasets/project/p1' ? { data: datasets } : served(url)
    );
    renderTwins([
      { ...comparisons[0], dataset_id: 'deg-a' },
      { ...comparisons[1], name: 'Uploaded', dataset_id: 'deg-up' },
    ]);

    const rowA = (await screen.findByRole('link', { name: 'KO_vs_WT' })).closest('tr') as HTMLElement;
    await waitFor(() => expect(within(rowA).getByText('First run')).toBeInTheDocument());
    const upload = screen.getByRole('link', { name: 'Uploaded' }).closest('tr') as HTMLElement;
    expect(within(upload).queryByText('deleted analysis')).not.toBeInTheDocument();
    expect(within(upload).queryByText('First run')).not.toBeInTheDocument();
  });
});
