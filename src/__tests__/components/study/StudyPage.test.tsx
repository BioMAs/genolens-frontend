/**
 * La page d'étude : l'en-tête, la ligne des analyses pas encore prêtes, la table des comparaisons
 * et les quatre volets repliés — à la place des onglets du projet, de son menu ⋯ et de la page
 * d'analyse.
 *
 * Les hooks de données sont réels, `api` est simulé et routé par URL. Les gestionnaires montés
 * par les volets (signets, listes, historique, ACP) sont des témoins : ils ont leurs tests.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StudyPage from '@/components/study/StudyPage';
import ProjectPage from '@/app/projects/[id]/page';
import type { ComparisonSummary } from '@/hooks/useProjectData';
import api from '@/utils/api';
import {
  DatasetStatus,
  DatasetType,
  SelfServiceAnalysisStatus,
  type Dataset,
  type SelfServiceAnalysis,
} from '@/types';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/projects/p1',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

jest.mock('@/hooks/useAutoTour', () => ({ useAutoTour: jest.fn() }));
jest.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'owner@example.com' }, loading: false }),
}));
jest.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({
    skin: true,
    targets: true,
    science: true,
    report: true,
    ai: true,
    loaded: true,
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

const SPACED = 'UVB 24 h + active vs UVB/2';

const comparison = (name: string, datasetId: string): ComparisonSummary => ({
  name,
  deg_up: 10,
  deg_down: 5,
  deg_total: 15,
  has_enrichment: false,
  dataset_id: datasetId,
  dataset_type: 'SINGLE',
});

let comparisons: ComparisonSummary[];
let analyses: SelfServiceAnalysis[];
let datasets: Dataset[];

/** Le propriétaire de l'étude ; l'utilisateur courant est `u1`. */
let ownerId = 'u1';
const projectOf = () => ({
  id: 'p1',
  name: 'Skin Study',
  description: 'Twelve donors, two time points.',
  owner_id: ownerId,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
});

function analysis(id: string, name: string, status: SelfServiceAnalysisStatus): SelfServiceAnalysis {
  return {
    id,
    project_id: 'p1',
    name,
    data_type: 'transcriptomics',
    status,
    matrix_dataset_id: null,
    samples_dataset_id: null,
    comparisons_dataset_id: null,
    params: {} as SelfServiceAnalysis['params'],
    result_dataset_ids: [],
    intermediate_dataset_ids: {},
    celery_task_id: null,
    current_step: null,
    progress_log: [],
    error_message: null,
    user_id: 'u1',
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  };
}

const DATASETS: Dataset[] = [
  {
    id: 'deg-1',
    project_id: 'p1',
    name: 'DEG KO vs WT',
    type: DatasetType.DEG,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  } as Dataset,
];

function routeApi() {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/projects/p1/summary') {
      return {
        data: {
          project: projectOf(),
          stats: {
            total_datasets: 1,
            total_comparisons: comparisons.length,
            processing_count: 0,
            ready_count: 1,
            failed_count: 0,
            original_files_count: 1,
          },
          comparisons,
          original_files: [],
        },
      };
    }
    if (url === '/analyses') return { data: { items: analyses, total: analyses.length } };
    if (url === '/datasets/project/p1') return { data: datasets };
    if (url === '/projects/p1/members') return { data: { members: [] } };
    if (url.includes('/volcano-plot/')) return { data: { points: [] } };
    throw new Error(`unexpected GET ${url}`);
  });
  mockApi.post.mockResolvedValue({ data: {} });
}

function renderStudy() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StudyPage projectId="p1" />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  comparisons = [comparison('KO_vs_WT', 'deg-1'), comparison(SPACED, 'deg-1')];
  analyses = [];
  datasets = DATASETS;
  ownerId = 'u1';
  routeApi();
});

describe('StudyPage — one page instead of the project tabs', () => {
  it('shows the study with no project tab at all', async () => {
    renderStudy();
    expect(await screen.findByRole('heading', { level: 1, name: 'Skin Study' })).toBeInTheDocument();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('is what /projects/{id} renders', async () => {
    const page = await ProjectPage({ params: Promise.resolve({ id: 'p1' }) });
    expect(page.type).toBe(StudyPage);
    expect(page.props).toEqual({ projectId: 'p1' });
  });

  it('carries a New analysis link straight to the new analysis page, with the study', async () => {
    renderStudy();
    expect(await screen.findByRole('link', { name: /New analysis/ })).toHaveAttribute(
      'href',
      '/new?project=p1'
    );
  });

  it('states the thresholds of the study, in the strict wording', async () => {
    window.localStorage.setItem('gl-thresholds:p1', JSON.stringify({ padj: 0.01, logfc: 1 }));
    renderStudy();
    expect(await screen.findByText('Thresholds: padj < 0.01, |log2FC| > 1')).toBeInTheDocument();
  });
});

describe('StudyPage — the comparisons (R60)', () => {
  it('lists every comparison of the study, not only the first page of twenty', async () => {
    comparisons = Array.from({ length: 25 }, (_, i) =>
      comparison(`C${String(i + 1).padStart(2, '0')}_vs_WT`, `deg-${i + 1}`)
    );
    renderStudy();
    expect(await screen.findByRole('link', { name: 'C25_vs_WT' })).toHaveAttribute(
      'href',
      '/projects/p1/comparisons/C25_vs_WT?datasetId=deg-25'
    );
    expect(screen.getAllByRole('checkbox', { name: /^Select / })).toHaveLength(25);
  });

  it('sends two ticked comparisons to the compare page, names encoded, each with its dataset', async () => {
    const user = userEvent.setup();
    renderStudy();
    await user.click(await screen.findByRole('checkbox', { name: 'Select KO_vs_WT' }));
    await user.click(screen.getByRole('checkbox', { name: `Select ${SPACED}` }));
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    expect(mockPush).toHaveBeenCalledWith(
      `/projects/p1/compare?c=KO_vs_WT&ds=deg-1&c=${encodeURIComponent(SPACED)}&ds=deg-1`
    );
  });

  it('says so when the study has no comparison yet', async () => {
    comparisons = [];
    renderStudy();
    expect(await screen.findByText(/No comparison yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('StudyPage — analyses that are not ready (R61)', () => {
  it('lists queued, running and failed analyses above the table, without a link to them', async () => {
    analyses = [
      analysis('a1', 'Batch-corrected run', SelfServiceAnalysisStatus.RUNNING),
      analysis('a2', 'Second run', SelfServiceAnalysisStatus.PENDING),
      { ...analysis('a3', 'Broken run', SelfServiceAnalysisStatus.FAILED), error_message: 'R exited with 1' },
      analysis('a4', 'Finished run', SelfServiceAnalysisStatus.DONE),
    ];
    renderStudy();

    const line = await screen.findByRole('list', { name: 'Analyses not ready' });
    const items = within(line).getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(items).toHaveLength(3);
    expect(items[0]).toMatch(/Batch-corrected run.*Running/);
    expect(items[1]).toMatch(/Second run.*Queued/);
    expect(items[2]).toMatch(/Broken run.*Failed/);
    expect(within(line).queryByText(/Finished run/)).not.toBeInTheDocument();

    // Plus de page d'analyse : rien n'y mène.
    expect(
      screen.queryAllByRole('link').filter((a) => a.getAttribute('href')?.includes('/analyses/'))
    ).toHaveLength(0);

    const table = screen.getByRole('table');
    expect(line.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('deletes a failed analysis from the status line, after confirmation (R68, R73)', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.delete.mockResolvedValue({ data: {} });
    analyses = [
      analysis('a1', 'Batch-corrected run', SelfServiceAnalysisStatus.RUNNING),
      analysis('a3', 'Broken run', SelfServiceAnalysisStatus.FAILED),
    ];
    const user = userEvent.setup();
    renderStudy();
    const line = await screen.findByRole('list', { name: 'Analyses not ready' });

    await user.click(within(line).getByRole('button', { name: 'Delete analysis, Broken run' }));
    expect(confirm).toHaveBeenCalledWith(
      'Delete analysis "Broken run"? Its comparisons and result files stay in the study.'
    );
    expect(mockApi.delete).toHaveBeenCalledWith('/analyses/a3');
    confirm.mockRestore();
  });

  it('keeps Cancel only on queued and running lines, as the old card did (R73)', async () => {
    analyses = [
      analysis('a1', 'Batch-corrected run', SelfServiceAnalysisStatus.RUNNING),
      analysis('a2', 'Second run', SelfServiceAnalysisStatus.PENDING),
      analysis('a3', 'Broken run', SelfServiceAnalysisStatus.FAILED),
    ];
    renderStudy();
    const line = await screen.findByRole('list', { name: 'Analyses not ready' });
    const [running, queued, failed] = within(line).getAllByRole('listitem');
    for (const item of [running, queued]) {
      expect(within(item).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
      expect(within(item).queryByRole('button', { name: /Delete analysis/ })).not.toBeInTheDocument();
    }
    expect(within(failed).getByRole('button', { name: 'Delete analysis, Broken run' })).toBeInTheDocument();
    expect(within(failed).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('lists a cancelled analysis as finished, with Delete analysis and no Cancel (R77)', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.delete.mockResolvedValue({ data: {} });
    analyses = [analysis('a5', 'Stopped run', SelfServiceAnalysisStatus.CANCELLED)];
    const user = userEvent.setup();
    renderStudy();
    const line = await screen.findByRole('list', { name: 'Analyses not ready' });
    const [item] = within(line).getAllByRole('listitem');
    expect(item).toHaveTextContent(/Stopped run.*Cancelled/);
    expect(within(item).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    await user.click(within(item).getByRole('button', { name: 'Delete analysis, Stopped run' }));
    expect(confirm).toHaveBeenCalledWith(
      'Delete analysis "Stopped run"? Its comparisons and result files stay in the study.'
    );
    expect(mockApi.delete).toHaveBeenCalledWith('/analyses/a5');
    confirm.mockRestore();
  });

  it('offers no deletion in the status line without the permission (R68)', async () => {
    ownerId = 'u2';
    analyses = [
      { ...analysis('a1', 'Batch-corrected run', SelfServiceAnalysisStatus.RUNNING), user_id: 'u9' },
      { ...analysis('a3', 'Broken run', SelfServiceAnalysisStatus.FAILED), user_id: 'u9' },
    ];
    renderStudy();
    const line = await screen.findByRole('list', { name: 'Analyses not ready' });
    expect(within(line).getAllByRole('listitem')).toHaveLength(2);
    expect(within(line).queryByRole('button', { name: /Delete analysis/ })).not.toBeInTheDocument();
  });

  it('shows no status line when every analysis is ready', async () => {
    analyses = [analysis('a4', 'Finished run', SelfServiceAnalysisStatus.DONE)];
    renderStudy();
    await screen.findByRole('table');
    expect(screen.queryByRole('list', { name: 'Analyses not ready' })).not.toBeInTheDocument();
  });
});

describe('StudyPage — after an analysis is deleted (R82, R83)', () => {
  afterEach(() => jest.restoreAllMocks());

  /** Un jeu DEG tel que le pipeline l'écrit : son nom est celui de sa comparaison. */
  const pipelineDeg = (id: string, analysisId: string): Dataset =>
    ({
      id,
      project_id: 'p1',
      name: 'KO_vs_WT',
      type: DatasetType.DEG,
      status: DatasetStatus.READY,
      created_at: '2026-11-20T00:00:00Z',
      updated_at: '2026-11-20T00:00:00Z',
      dataset_metadata: { analysis_id: analysisId, comparison_name: 'KO_vs_WT' },
    }) as Dataset;

  it('keeps the comparisons of the deleted analysis in the table, named as deleted', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.delete.mockImplementation(async (url: string) => {
      const id = url.split('/').pop();
      analyses = analyses.filter((a) => a.id !== id);
      return { data: {} };
    });
    analyses = [
      analysis('a1', 'First run', SelfServiceAnalysisStatus.DONE),
      analysis('a2', 'Re-run with new parameters', SelfServiceAnalysisStatus.DONE),
    ];
    datasets = [pipelineDeg('deg-a', 'a1'), pipelineDeg('deg-b', 'a2')];
    comparisons = [comparison('KO_vs_WT', 'deg-a'), comparison('KO_vs_WT', 'deg-b')];
    const user = userEvent.setup();
    renderStudy();

    // Avant : deux lignes du même nom, chacune avec le nom de son analyse.
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getByText('First run')).toBeInTheDocument());
    expect(within(table).getByText('Re-run with new parameters')).toBeInTheDocument();

    await user.click(screen.getByText('Method and quality'));
    const block = await screen.findByRole('region', { name: 'First run' });
    await user.click(within(block).getByRole('button', { name: 'Delete analysis, First run' }));

    // Après : les deux comparaisons restent, la première dit que son analyse n'existe plus.
    await waitFor(() => expect(within(table).getByText('deleted analysis')).toBeInTheDocument());
    expect(within(table).queryByText('First run')).not.toBeInTheDocument();
    expect(within(table).getAllByRole('link', { name: 'KO_vs_WT' })).toHaveLength(2);
    expect(within(table).getByText('Re-run with new parameters')).toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: 'From a deleted analysis' })
    ).toBeInTheDocument();
  });
});

describe('StudyPage — the four panels', () => {
  it('folds the four panels, in the order of the spec', async () => {
    renderStudy();
    await screen.findByRole('table');
    const titles = ['Samples and design', 'Method and quality', 'Saved genes', 'People and activity'];
    const panels = titles.map((title) => screen.getByText(title).closest('details'));
    panels.forEach((panel) => {
      expect(panel).not.toBeNull();
      expect(panel).not.toHaveAttribute('open');
    });
  });

  it('mounts nothing heavy until a panel is opened', async () => {
    const user = userEvent.setup();
    renderStudy();
    await screen.findByRole('table');
    expect(screen.queryByTestId('project-history')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bookmarks')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gene-lists')).not.toBeInTheDocument();

    await user.click(screen.getByText('People and activity'));
    expect(await screen.findByTestId('project-history')).toBeInTheDocument();
    expect(screen.queryByTestId('bookmarks')).not.toBeInTheDocument();
  });
});

describe('StudyPage — Reprocess DEG has left the reading (R64)', () => {
  it('offers Reprocess DEG in Method and quality', async () => {
    const user = userEvent.setup();
    renderStudy();
    await screen.findByRole('table');
    await user.click(screen.getByText('Method and quality'));
    const button = await screen.findByRole('button', { name: /^Reprocess DEG/ });
    await user.click(button);
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/deg-1/reprocess');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Reprocessing…/ })).toBeDisabled()
    );
  });
});
