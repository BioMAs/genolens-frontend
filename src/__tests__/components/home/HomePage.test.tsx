/**
 * L'accueil : reprendre la dernière lecture, les études, les calculs en cours, les dernières notes.
 *
 * Les hooks de données sont réels, `api` est simulé et routé par URL. Le routage REFUSE toute
 * adresse que l'accueil n'a pas de raison de demander (le résumé d'une étude, la liste des
 * comparaisons, le forfait) : c'est ce qui prouve qu'il ne demande rien de plus que le tableau de
 * bord d'avant, et rien de plus par étude que ses statistiques.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AxiosRequestConfig } from 'axios';
import HomePage from '@/components/home/HomePage';
import { LAST_READING_KEY } from '@/components/reading/lastReading';
import { NEAR_VIEWPORT_MARGIN } from '@/components/study/useNearViewport';
import { useAutoTour } from '@/hooks/useAutoTour';
import api from '@/utils/api';
import { SelfServiceAnalysisStatus, type Project, type SelfServiceAnalysis } from '@/types';
import type { ProjectDashboardStats } from '@/types/project-stats';
import type { ActivityLogEntry } from '@/types/history';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

jest.mock('@/hooks/useAutoTour', () => ({ useAutoTour: jest.fn() }));
jest.mock('@/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ user: { id: 'u1', email: 'me@example.com' }, loading: false }),
}));

const study = (id: string, name: string, updated_at = '2026-11-20T09:00:00Z'): Project => ({
  id,
  name,
  owner_id: 'u1',
  species: 'Homo sapiens',
  created_at: '2026-11-01T00:00:00Z',
  updated_at,
});

const statsOf = (id: string, overrides: Partial<ProjectDashboardStats> = {}): ProjectDashboardStats => ({
  project_id: id,
  project_name: id,
  total_datasets: 3,
  datasets_ready: 3,
  datasets_processing: 0,
  datasets_failed: 0,
  dataset_breakdown: { matrix: 1, deg: 2, enrichment: 0, metadata: 0, other: 0 },
  total_comparisons: 2,
  total_deg_genes: 0,
  total_enrichment_pathways: 0,
  total_bookmarks: 0,
  total_gene_lists: 0,
  total_comments: 0,
  total_members: 1,
  total_activity_events: 0,
  activity_last_7_days: { datasets_uploaded: 0, bookmarks_created: 0, comments_added: 0, analyses_run: 0 },
  last_activity_at: null,
  ...overrides,
});

const event = (id: string, project_id: string, overrides: Partial<ActivityLogEntry> = {}): ActivityLogEntry => ({
  id,
  project_id,
  user_id: 'u1',
  event_type: 'comment_added',
  entity_type: 'comparison',
  entity_name: 'KO_vs_WT',
  extra_metadata: {},
  created_at: '2026-11-24T10:00:00Z',
  ...overrides,
});

const analysis = (
  id: string,
  project_id: string,
  status: SelfServiceAnalysisStatus,
  name = 'Run 1'
): SelfServiceAnalysis => ({
  id,
  project_id,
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
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
});

let projects: Project[];
let analyses: Record<string, SelfServiceAnalysis[]>;
/** Ce que `dashboard-stats` rend d'une étude ; une fonction pour une réponse qui change d'une demande à l'autre. */
let stats: Record<string, Partial<ProjectDashboardStats> | (() => Partial<ProjectDashboardStats>)>;
let history: Record<string, ActivityLogEntry[]>;
let requests: Array<{ url: string; params?: Record<string, unknown> }>;
let listFails: boolean;

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  projects = [];
  analyses = {};
  stats = {};
  history = {};
  requests = [];
  listFails = false;

  mockApi.get.mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
    requests.push({ url, params: config?.params });
    if (url === '/projects/') {
      if (listFails) throw new Error('boom');
      const search = String(config?.params?.search ?? '').toLowerCase();
      const items = projects.filter((p) => p.name.toLowerCase().includes(search));
      return { data: { items, total: items.length, page: 1, page_size: 100 } };
    }
    const stat = url.match(/^\/projects\/([^/]+)\/dashboard-stats$/);
    if (stat) {
      const given = stats[stat[1]];
      return { data: statsOf(stat[1], typeof given === 'function' ? given() : given) };
    }
    if (url === '/analyses') {
      const items = analyses[String(config?.params?.project_id)] ?? [];
      return { data: { items, total: items.length } };
    }
    const log = url.match(/^\/projects\/([^/]+)\/history$/);
    if (log) {
      const items = history[log[1]] ?? [];
      return { data: { items, total: items.length, limit: 6, offset: 0 } };
    }
    // Le profil, que lit le pouls du compte (quotas) — et que la barre du haut lit deja dans l'app.
    if (url === '/users/me') {
      return { data: { id: 'u1', email: 'ada@example.test', full_name: 'Ada Lovelace', analyses_quota: 10, analyses_used_this_month: 3, max_projects: 5, project_count: 2 } };
    }
    throw new Error(`unexpected request: ${url}`);
  });
});

/** Le client de l'application (`QueryProvider`), sans sa relance : fraîcheur de 2 min, rien à la remontée. */
const appClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 2,
        gcTime: 1000 * 60 * 5,
        refetchOnWindowFocus: false,
        refetchOnMount: false,
        retry: false,
      },
    },
  });

function renderHome(client: QueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <QueryClientProvider client={client}>
      <HomePage />
    </QueryClientProvider>
  );
}

const studiesTable = () => screen.findByRole('table', { name: /studies/i });
const rowOf = (name: string) =>
  within(screen.getByRole('table')).getByRole('link', { name }).closest('tr') as HTMLElement;

describe('HomePage — the resume card', () => {
  it('shows no card when no reading was ever opened', async () => {
    projects = [study('p1', 'Skin Study')];
    renderHome();
    await studiesTable();
    expect(screen.queryByRole('link', { name: /KO vs WT/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Pick up where you left off')).not.toBeInTheDocument();
  });

  it('shows the card of the last reading, with its study, when one was opened', async () => {
    projects = [study('p1', 'Skin Study')];
    window.localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({
        projectId: 'p1',
        comparisonName: 'KO_vs_WT',
        studyName: 'Skin Study',
        answers: { counts: '12 up and 3 down', meaning: 'The barrier is reinforced.' },
        at: '2026-11-24T10:00:00.000Z',
      })
    );
    renderHome();

    const card = await screen.findByRole('link', { name: /KO vs WT/ });
    expect(card).toHaveAttribute('href', '/projects/p1/comparisons/KO_vs_WT');
    expect(within(card).getByText('12 up and 3 down')).toBeInTheDocument();
    expect(within(card).getByText('The barrier is reinforced.')).toBeInTheDocument();
  });

  it('shows no card for a study the account no longer lists (deleted, or another account’s)', async () => {
    // L'entrée est par navigateur : celle d'un autre compte, ou d'une étude supprimée, ne s'affiche pas.
    projects = [study('p1', 'Skin Study')];
    window.localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({ projectId: 'other-account', comparisonName: 'KO_vs_WT', studyName: 'Someone else’s study' })
    );
    renderHome();
    await studiesTable();
    expect(screen.queryByRole('link', { name: /KO vs WT/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Someone else/)).not.toBeInTheDocument();
  });

  it('keeps the card when the list is cut short and cannot tell', async () => {
    projects = [study('p1', 'Skin Study')];
    // La liste dit 150 études et n'en rend qu'une : elle ne permet pas de juger d'une autre.
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/projects/') return { data: { items: projects, total: 150, page: 1, page_size: 100 } };
      if (/\/dashboard-stats$/.test(url)) return { data: statsOf('p1') };
      return { data: { items: [], total: 0, limit: 6, offset: 0 } };
    });
    window.localStorage.setItem(LAST_READING_KEY, JSON.stringify({ projectId: 'p77', comparisonName: 'KO_vs_WT' }));
    renderHome();
    await studiesTable();
    expect(await screen.findByRole('link', { name: /KO vs WT/ })).toBeInTheDocument();
    expect(screen.getByText(/The 1 most recently updated of 150 studies/)).toBeInTheDocument();
  });

  it('asks the server for nothing on its account', async () => {
    projects = [study('p1', 'Skin Study')];
    window.localStorage.setItem(
      LAST_READING_KEY,
      JSON.stringify({ projectId: 'p1', comparisonName: 'KO_vs_WT' })
    );
    renderHome();
    await screen.findByRole('link', { name: /KO vs WT/ });
    await studiesTable();
    // Les seules demandes sont celles de la liste, des statistiques et de l'historique.
    expect(requests.map((r) => r.url).filter((u) => /KO_vs_WT|comparisons/.test(u))).toEqual([]);
  });
});

describe('HomePage — an account with no study', () => {
  it('says so, in a sentence, with one button to start from a count table', async () => {
    renderHome();

    expect(await screen.findByText('No study yet')).toBeInTheDocument();
    expect(screen.getByText(/one count table/i)).toBeInTheDocument();
    const start = screen.getByRole('link', { name: 'Start with your count table' });
    expect(start).toHaveAttribute('href', '/new');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Computing now')).not.toBeInTheDocument();
  });

  it('shows no resume card on an empty account, whatever the last reading was', async () => {
    // Un compte sans étude n'a rien à reprendre : la carte n'est montée qu'avec la liste des études.
    window.localStorage.setItem(LAST_READING_KEY, JSON.stringify({ projectId: 'gone', comparisonName: 'A_vs_B' }));
    renderHome();
    expect(await screen.findByText('No study yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /A vs B/ })).not.toBeInTheDocument();
  });
});

describe('HomePage — the studies', () => {
  it('lists each study with its comparisons, its state and its last update, most recent first', async () => {
    projects = [study('p1', 'Skin Study', '2026-11-24T09:00:00Z'), study('p2', 'Liver atlas', '2026-11-10T09:00:00Z')];
    stats = { p1: { total_comparisons: 5 }, p2: { total_comparisons: 1, datasets_processing: 2 } };
    renderHome();

    const table = await studiesTable();
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Study',
      'Comparisons',
      'State',
      'Updated',
      'Actions',
    ]);

    const first = await waitFor(() => {
      const row = rowOf('Skin Study');
      expect(within(row).getByText('5')).toBeInTheDocument();
      return row;
    });
    expect(within(first).getByRole('link', { name: 'Skin Study' })).toHaveAttribute('href', '/projects/p1');
    expect(within(first).getByText('Ready')).toBeInTheDocument();

    const second = rowOf('Liver atlas');
    await waitFor(() => expect(within(second).getByText('Computing')).toBeInTheDocument());
    expect(within(second).getByText('1')).toBeInTheDocument();

    // L'ordre est celui de la liste du serveur, triée sur la dernière mise à jour.
    const listCall = requests.find((r) => r.url === '/projects/');
    expect(listCall?.params).toMatchObject({ sort_by: 'updated_at', sort_order: 'desc' });
    const names = within(table).getAllByRole('link').map((a) => a.textContent);
    expect(names).toEqual(['Skin Study', 'Liver atlas']);
  });

  it('marks a study with a dataset in progress as Computing, and the others as Ready', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    stats = { p1: { datasets_processing: 1, datasets_ready: 2 } };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
    expect(within(rowOf('Liver atlas')).getByText('Ready')).toBeInTheDocument();
  });

  it('reads Failed, not Ready, for a study with failed datasets and no results', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    stats = {
      p1: { datasets_failed: 1, datasets_ready: 1, total_comparisons: 0 },
    };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Failed')).toBeInTheDocument());
    expect(within(rowOf('Skin Study')).queryByText('Ready')).not.toBeInTheDocument();
    // Les autres études ne changent pas.
    expect(within(rowOf('Liver atlas')).getByText('Ready')).toBeInTheDocument();
  });

  it('reads “Ready · 2 failed” for a study with results and failed datasets', async () => {
    projects = [study('p1', 'Skin Study')];
    stats = { p1: { datasets_failed: 2, datasets_ready: 3, total_comparisons: 4 } };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Ready · 2 failed')).toBeInTheDocument());
    expect(within(rowOf('Skin Study')).queryByText('Failed')).not.toBeInTheDocument();
  });

  it('keeps Computing over the failures while something is still in progress', async () => {
    projects = [study('p1', 'Skin Study')];
    stats = { p1: { datasets_processing: 1, datasets_failed: 1, total_comparisons: 0 } };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
    expect(within(rowOf('Skin Study')).queryByText('Failed')).not.toBeInTheDocument();
  });

  it('does not say Ready before it knows', async () => {
    projects = [study('p1', 'Skin Study')];
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/projects/') return { data: { items: projects, total: 1, page: 1, page_size: 100 } };
      return new Promise(() => {}); // statistiques et historique n'arrivent jamais
    });
    renderHome();
    await studiesTable();

    expect(within(rowOf('Skin Study')).queryByText('Ready')).not.toBeInTheDocument();
    expect(within(rowOf('Skin Study')).queryByText('Computing')).not.toBeInTheDocument();
  });

  it('says the list did not load, and loads it again on request', async () => {
    projects = [study('p1', 'Skin Study')];
    listFails = true;
    renderHome();

    expect(await screen.findByRole('alert')).toHaveTextContent(/did not load/i);
    listFails = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Skin Study' })).toBeInTheDocument();
  });
});

describe('HomePage — deleting a study (the one gesture the projects list alone offered)', () => {
  beforeEach(() => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    mockApi.delete.mockResolvedValue({ data: undefined });
  });

  /** Ouvre le dialogue d'une étude et y tape son nom, prêt à confirmer. */
  async function confirmDeletionOf(name: string) {
    await userEvent.click(screen.getByRole('button', { name: `Delete ${name}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete study' });
    await userEvent.type(within(dialog).getByLabelText(new RegExp(`Type ${name} to confirm`)), name);
    return dialog;
  }

  it('asks for the study name before deleting, then deletes it and refreshes the list', async () => {
    renderHome();
    await studiesTable();

    await userEvent.click(screen.getByRole('button', { name: 'Delete Liver atlas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete study' });
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText(/Type Liver atlas to confirm/), 'Liver atlas');
    projects = [study('p1', 'Skin Study')];
    await userEvent.click(confirm);

    await waitFor(() => expect(mockApi.delete).toHaveBeenCalledWith('/projects/p2'));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Liver atlas' })).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skin Study' })).toBeInTheDocument();
  });

  it('deletes nothing when the dialog is cancelled', async () => {
    renderHome();
    await studiesTable();

    await userEvent.click(screen.getByRole('button', { name: 'Delete Skin Study' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    expect(mockApi.delete).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says study, never project: the page says study', async () => {
    renderHome();
    await studiesTable();

    await userEvent.click(screen.getByRole('button', { name: 'Delete Skin Study' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete study' });

    expect(dialog).toHaveTextContent(/members of this study will be permanently deleted/);
    expect(dialog).not.toHaveTextContent(/project/i);
    expect(screen.getByRole('button', { name: 'Delete Skin Study' })).toHaveAttribute('title', 'Delete study');
  });

  it('tells the person who cannot delete that only the owner can, instead of inviting a retry', async () => {
    mockApi.delete.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: {} } });
    renderHome();
    await studiesTable();

    const dialog = await confirmDeletionOf('Liver atlas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Only the study owner can delete it.');
    expect(within(dialog).queryByText(/try again/i)).not.toBeInTheDocument();
    // L'étude est toujours là.
    expect(screen.getByRole('link', { name: 'Liver atlas' })).toBeInTheDocument();
  });

  it('keeps “Please try again” for a failure a retry can fix', async () => {
    mockApi.delete.mockRejectedValue({ isAxiosError: true, response: { status: 500, data: {} } });
    renderHome();
    await studiesTable();

    const dialog = await confirmDeletionOf('Liver atlas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Deletion failed. Please try again.');
  });

  it('keeps “Please try again” when the server could not be reached', async () => {
    mockApi.delete.mockRejectedValue(new Error('Network Error'));
    renderHome();
    await studiesTable();

    const dialog = await confirmDeletionOf('Liver atlas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Deletion failed. Please try again.');
  });

  it('is a 44 px target: a 36 px button in a 44 px row, the rest in a pseudo-element', async () => {
    renderHome();
    await studiesTable();

    const button = screen.getByRole('button', { name: 'Delete Skin Study' });
    // Même geste que la barre : le bouton fait 36 px, `after:-inset-1` porte la zone de clic à 44 px, et la
    // ligne fait 44 px pour que deux zones voisines ne se recouvrent pas.
    expect(button.className).toMatch(/\bh-9\b/);
    expect(button.className).toMatch(/\bw-9\b/);
    expect(button.className).toMatch(/\bafter:-inset-1\b/);
    expect(button.className).toMatch(/\brelative\b/);
    expect(button.closest('td')?.className).toMatch(/\bpy-1\b/);
  });
});

describe('HomePage — searching the studies (the projects list’s filter)', () => {
  beforeEach(() => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
  });

  it('asks the server to filter, once typing pauses, and shows what comes back', async () => {
    renderHome();
    await studiesTable();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: ' liver ' } });
    // Debounced: nothing is sent while the field is still changing.
    expect(requests.some((r) => r.url === '/projects/' && r.params?.search)).toBe(false);

    await waitFor(() =>
      expect(requests.some((r) => r.url === '/projects/' && r.params?.search === 'liver')).toBe(true)
    );
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Skin Study' })).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Liver atlas' })).toBeInTheDocument();
    const filtered = requests.find((r) => r.params?.search === 'liver');
    expect(filtered?.params).toMatchObject({ sort_by: 'updated_at', sort_order: 'desc', page_size: 100 });
  });

  it('says nothing matches, and clears the search from there', async () => {
    renderHome();
    await studiesTable();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: 'zzz' } });
    expect(await screen.findByText('No matching studies')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByRole('link', { name: 'Skin Study' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search studies' })).toHaveValue('');
  });

  it('keeps Computing now whole while the table is filtered', async () => {
    stats = { p2: { datasets_processing: 1 } };
    renderHome();
    await studiesTable();
    const computing = () => screen.getByRole('region', { name: 'Computing now' });
    expect(await within(computing()).findByRole('link', { name: 'Liver atlas' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: 'skin' } });
    await waitFor(() =>
      expect(within(screen.getByRole('table')).queryByRole('link', { name: 'Liver atlas' })).not.toBeInTheDocument()
    );
    // Le tableau est filtré ; ce qui calcule ne dépend pas de la recherche.
    expect(within(computing()).getByRole('link', { name: 'Liver atlas' })).toBeInTheDocument();
  });

  it('says the studies did not load when the search fails, instead of saying nothing matches', async () => {
    renderHome();
    await studiesTable();
    const previous = mockApi.get.getMockImplementation();
    mockApi.get.mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
      if (url === '/projects/' && config?.params?.search) throw new Error('boom');
      return previous!(url, config);
    });

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: 'liver' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('The studies did not load');
    expect(screen.queryByText('No matching studies')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('has no New Project button and no sort control: the bar’s New analysis creates a study', async () => {
    renderHome();
    await studiesTable();
    expect(screen.queryByRole('button', { name: /new project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /new project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('HomePage — computing now', () => {
  it('lists the studies with something in progress, linked to the study', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    stats = { p1: { datasets_processing: 2 } };
    renderHome();

    const panel = await screen.findByRole('region', { name: 'Computing now' });
    const link = await within(panel).findByRole('link', { name: 'Skin Study' });
    expect(link).toHaveAttribute('href', '/projects/p1');
    expect(within(panel).getByText(/2 datasets/)).toBeInTheDocument();
    expect(within(panel).queryByRole('link', { name: 'Liver atlas' })).not.toBeInTheDocument();
  });

  it('says nothing is computing when nothing is', async () => {
    projects = [study('p1', 'Skin Study')];
    renderHome();
    const panel = await screen.findByRole('region', { name: 'Computing now' });
    expect(await within(panel).findByText('Nothing is computing.')).toBeInTheDocument();
  });
});

describe('HomePage — latest notes', () => {
  it('reuses the activity feed of the dashboard, under its new name', async () => {
    projects = [study('p1', 'Skin Study')];
    history = { p1: [event('e1', 'p1'), event('e2', 'p1', { user_id: 'u2', event_type: 'gsea_run' })] };
    renderHome();

    const notes = await screen.findByRole('region', { name: 'Latest notes' });
    await waitFor(() => expect(within(notes).getByText(/You/)).toBeInTheDocument());
    expect(within(notes).getByText(/commented on/)).toBeInTheDocument();
    expect(within(notes).getByText(/A collaborator/)).toBeInTheDocument();
    expect(within(notes).getAllByRole('link', { name: 'Skin Study' })[0]).toHaveAttribute('href', '/projects/p1');
  });

  it('says nothing happened yet when the history is empty', async () => {
    projects = [study('p1', 'Skin Study')];
    renderHome();
    const notes = await screen.findByRole('region', { name: 'Latest notes' });
    expect(await within(notes).findByText(/Nothing yet/)).toBeInTheDocument();
  });
});

describe('HomePage — no request fan-out beyond what the dashboard made', () => {
  it('asks for the list once, the statistics of each study once, the history of five at most', async () => {
    projects = Array.from({ length: 9 }, (_, i) => study(`p${i + 1}`, `Study ${i + 1}`, `2026-11-${10 + i}T09:00:00Z`));
    stats = { p9: { datasets_processing: 1 } };
    renderHome();
    await studiesTable();
    await waitFor(() => expect(within(rowOf('Study 9')).getByText('Computing')).toBeInTheDocument());
    await waitFor(() => expect(requests.filter((r) => /\/history$/.test(r.url)).length).toBeGreaterThan(0));

    const urls = requests.map((r) => r.url);
    expect(urls.filter((u) => u === '/projects/')).toHaveLength(1);
    expect(urls.filter((u) => /\/dashboard-stats$/.test(u))).toHaveLength(9);
    expect(new Set(urls.filter((u) => /\/dashboard-stats$/.test(u))).size).toBe(9);
    expect(urls.filter((u) => /\/history$/.test(u)).length).toBeLessThanOrEqual(5);
    // Les analyses : une demande par ligne affichée, jamais deux (ici sans observateur, tout est à l'écran).
    const analysesCalls = requests.filter((r) => r.url === '/analyses');
    expect(analysesCalls.map((r) => r.params?.project_id).sort()).toEqual(projects.map((p) => p.id).sort());
    // Le profil une fois (le pouls du compte ; la barre du haut le lit deja sous la meme cle).
    expect(urls.filter((u) => u === '/users/me')).toHaveLength(1);
    // Ni le résumé d'une étude, ni la liste des comparaisons, ni le forfait : rien d'autre.
    expect(
      urls.filter((u) => !/^(\/projects\/($|[^/]+\/(dashboard-stats|history)$)|\/analyses$|\/users\/me$)/.test(u))
    ).toEqual([]);
  });
});

/**
 * Les statistiques ne comptent que les jeux « en cours » : une analyse GenoLens ne crée aucun jeu tant
 * qu'elle tourne. L'accueil lit donc aussi les analyses de chaque ligne affichée.
 */
describe('HomePage — a run that has created no dataset yet', () => {
  /** Une étude sans jeu ni comparaison : tout ce qu'on en sait vient de son analyse. */
  const EMPTY_STATS = { total_datasets: 0, datasets_ready: 0, total_comparisons: 0 };

  it('reads Computing, and is listed in Computing now, for a running analysis and no dataset', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    stats = { p1: EMPTY_STATS };
    analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.RUNNING, 'Re-run')] };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
    expect(within(rowOf('Skin Study')).queryByText('Ready')).not.toBeInTheDocument();

    const panel = screen.getByRole('region', { name: 'Computing now' });
    expect(within(panel).getByRole('link', { name: 'Skin Study' })).toHaveAttribute('href', '/projects/p1');
    expect(within(panel).getByText('1 analysis in progress')).toBeInTheDocument();
    expect(within(panel).queryByRole('link', { name: 'Liver atlas' })).not.toBeInTheDocument();
  });

  it('reads Computing for a queued analysis too', async () => {
    projects = [study('p1', 'Skin Study')];
    stats = { p1: EMPTY_STATS };
    analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.PENDING)] };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
  });

  it('lists, in Computing now, the studies with a run AND the ones the statistics say are processing', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas'), study('p3', 'Gut cohort')];
    stats = { p1: EMPTY_STATS, p2: { datasets_processing: 2 } };
    analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.RUNNING)] };
    renderHome();
    await studiesTable();

    const panel = screen.getByRole('region', { name: 'Computing now' });
    await waitFor(() => expect(within(panel).getByRole('link', { name: 'Skin Study' })).toBeInTheDocument());
    expect(within(panel).getByRole('link', { name: 'Liver atlas' })).toBeInTheDocument();
    expect(within(panel).getByText('2 datasets in progress')).toBeInTheDocument();
    expect(within(panel).queryByRole('link', { name: 'Gut cohort' })).not.toBeInTheDocument();
  });

  it('does not read Computing for an analysis that is over, failed or cancelled', async () => {
    projects = [study('p1', 'Skin Study')];
    stats = { p1: EMPTY_STATS };
    analyses = {
      p1: [
        analysis('a1', 'p1', SelfServiceAnalysisStatus.DONE),
        analysis('a2', 'p1', SelfServiceAnalysisStatus.FAILED),
        analysis('a3', 'p1', SelfServiceAnalysisStatus.CANCELLED),
      ],
    };
    renderHome();
    await studiesTable();
    await waitFor(() => expect(requests.some((r) => r.url === '/analyses')).toBe(true));

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('No results yet')).toBeInTheDocument());
    expect(within(rowOf('Skin Study')).queryByText('Computing')).not.toBeInTheDocument();
  });
});

describe('HomePage — a study with no comparison never reads Ready', () => {
  it('reads No results yet for a study with no dataset', async () => {
    projects = [study('p1', 'Skin Study')];
    stats = { p1: { total_datasets: 0, datasets_ready: 0, total_comparisons: 0 } };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('No results yet')).toBeInTheDocument());
    expect(within(rowOf('Skin Study')).queryByText('Ready')).not.toBeInTheDocument();
  });

  it('reads No results yet for a study whose datasets are only waiting (PENDING)', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    stats = { p1: { total_datasets: 2, datasets_ready: 0, total_comparisons: 0 } };
    renderHome();
    await studiesTable();

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('No results yet')).toBeInTheDocument());
    // L'étude qui a des comparaisons reste « Ready ».
    expect(within(rowOf('Liver atlas')).getByText('Ready')).toBeInTheDocument();
  });
});

describe('HomePage — the analyses of a row load when it nears the screen', () => {
  /** Un IntersectionObserver à la main : on dit quelle ligne entre dans la marge, et quand. */
  class FakeObserver {
    static all: FakeObserver[] = [];
    target: Element | null = null;
    constructor(
      private readonly callback: IntersectionObserverCallback,
      readonly init?: IntersectionObserverInit
    ) {
      FakeObserver.all.push(this);
    }
    observe(element: Element) {
      this.target = element;
    }
    disconnect() {}
    unobserve() {}
    takeRecords() {
      return [];
    }
    intersect() {
      this.callback(
        [{ isIntersecting: true, target: this.target } as unknown as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      );
    }
  }

  beforeEach(() => {
    FakeObserver.all = [];
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      value: FakeObserver,
      configurable: true,
      writable: true,
    });
  });
  afterEach(() => {
    delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  });

  const observerOf = (name: string) =>
    FakeObserver.all.find((o) => o.target === rowOf(name)) as FakeObserver;
  const analysesRequested = () => requests.filter((r) => r.url === '/analyses').map((r) => r.params?.project_id);

  it('makes no analyses request for an off-screen row until it intersects', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    renderHome();
    await studiesTable();
    // Les statistiques, elles, arrivent pour toutes les lignes : ce sont celles du tableau de bord.
    await waitFor(() => expect(requests.filter((r) => /dashboard-stats$/.test(r.url))).toHaveLength(2));

    expect(analysesRequested()).toEqual([]);
    // Chaque ligne est observée, avec la marge des autres tables (une ligne est prête avant d'être vue).
    expect(FakeObserver.all.map((o) => o.init?.rootMargin)).toEqual([NEAR_VIEWPORT_MARGIN, NEAR_VIEWPORT_MARGIN]);

    // La première est à l'écran : l'observateur la signale dès sa première passe.
    act(() => observerOf('Skin Study').intersect());
    await waitFor(() => expect(analysesRequested()).toEqual(['p1']));

    // L'autre attend d'approcher.
    expect(analysesRequested()).not.toContain('p2');
    act(() => observerOf('Liver atlas').intersect());
    await waitFor(() => expect(analysesRequested().sort()).toEqual(['p1', 'p2']));
  });

  it('reads Computing from a row only once its analyses are loaded', async () => {
    projects = [study('p1', 'Skin Study')];
    stats = { p1: { total_datasets: 0, datasets_ready: 0, total_comparisons: 0 } };
    analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.RUNNING)] };
    renderHome();
    await studiesTable();
    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('No results yet')).toBeInTheDocument());

    act(() => observerOf('Skin Study').intersect());

    await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
    expect(within(screen.getByRole('region', { name: 'Computing now' })).getByText('1 analysis in progress')).toBeInTheDocument();
  });

  it('observes the rows of the filtered table, not the ones the search removed', async () => {
    projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
    renderHome();
    await studiesTable();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search studies' }), { target: { value: 'liver' } });
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Skin Study' })).not.toBeInTheDocument());
    // La table passe par un squelette le temps de la recherche : on attend que la ligne soit revenue.
    await waitFor(() => expect(within(screen.getByRole('table')).getByRole('link', { name: 'Liver atlas' })).toBeInTheDocument());

    act(() => observerOf('Liver atlas').intersect());
    await waitFor(() => expect(analysesRequested()).toEqual(['p2']));
  });
});

describe('HomePage — staying up to date', () => {
  const statsCalls = (id?: string) =>
    requests.filter((r) => (id ? r.url === `/projects/${id}/dashboard-stats` : /dashboard-stats$/.test(r.url))).length;
  const listCalls = () => requests.filter((r) => r.url === '/projects/').length;
  const analysesCalls = () => requests.filter((r) => r.url === '/analyses').length;

  describe('on return, with the app’s own client (nothing refetches on mount by default)', () => {
    afterEach(() => jest.restoreAllMocks());

    it('asks again for what has gone stale', async () => {
      projects = [study('p1', 'Skin Study')];
      stats = { p1: { total_comparisons: 1 } };
      const client = appClient();
      const first = renderHome(client);
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('1')).toBeInTheDocument());
      first.unmount();
      expect([listCalls(), statsCalls('p1'), analysesCalls()]).toEqual([1, 1, 1]);

      // Le temps passe (plus que la fraîcheur de la liste, 2 min) et l'étude a livré des résultats.
      const later = Date.now() + 3 * 60 * 1000;
      jest.spyOn(Date, 'now').mockReturnValue(later);
      stats = { p1: { total_comparisons: 5 } };
      renderHome(client);
      await studiesTable();

      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('5')).toBeInTheDocument());
      expect([listCalls(), statsCalls('p1'), analysesCalls()]).toEqual([2, 2, 2]);
    });

    it('does not ask again for what is still fresh', async () => {
      projects = [study('p1', 'Skin Study')];
      const client = appClient();
      const first = renderHome(client);
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Ready')).toBeInTheDocument());
      first.unmount();

      renderHome(client);
      await studiesTable();
      expect(within(rowOf('Skin Study')).getByText('Ready')).toBeInTheDocument();
      expect([listCalls(), statsCalls('p1'), analysesCalls()]).toEqual([1, 1, 1]);
    });
  });

  describe('while something computes (every 15 s)', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    /** Fait passer le temps, et laisse les demandes et les rendus qui en découlent s'achever. */
    const elapse = async (ms: number) => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
      await act(async () => {
        await Promise.resolve();
      });
    };

    it('polls the studies and the statistics of the studies that compute, and shows the result', async () => {
      projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
      stats = { p1: { datasets_processing: 1, total_comparisons: 0 } };
      renderHome(appClient());
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
      const before = { list: listCalls(), p1: statsCalls('p1'), p2: statsCalls('p2') };

      await elapse(14_000);
      expect(statsCalls('p1')).toBe(before.p1);

      stats = { p1: { datasets_processing: 0, total_comparisons: 3 } };
      await elapse(1_000);
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Ready')).toBeInTheDocument());
      expect(statsCalls('p1')).toBe(before.p1 + 1);
      expect(listCalls()).toBe(before.list + 1);
      // Une étude qui ne calcule pas n'est pas redemandée.
      expect(statsCalls('p2')).toBe(before.p2);
      // Et la ligne a pris le nouveau compte.
      expect(within(rowOf('Skin Study')).getByText('3')).toBeInTheDocument();
    });

    it('stops polling once nothing computes any more', async () => {
      projects = [study('p1', 'Skin Study')];
      stats = { p1: { datasets_processing: 1 } };
      renderHome(appClient());
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());

      stats = { p1: { datasets_processing: 0 } };
      await elapse(15_000);
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Ready')).toBeInTheDocument());
      const settled = { list: listCalls(), p1: statsCalls('p1') };

      await elapse(60_000);
      expect([listCalls(), statsCalls('p1')]).toEqual([settled.list, settled.p1]);
    });

    it('does not poll when no study computes', async () => {
      projects = [study('p1', 'Skin Study'), study('p2', 'Liver atlas')];
      renderHome(appClient());
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Ready')).toBeInTheDocument());
      const before = requests.length;

      await elapse(60_000);

      expect(requests.length).toBe(before);
    });

    it('polls the analyses of a running study every 15 s, not every 5', async () => {
      projects = [study('p1', 'Skin Study')];
      stats = { p1: { total_datasets: 0, datasets_ready: 0, total_comparisons: 0 } };
      analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.RUNNING)] };
      renderHome(appClient());
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
      const before = analysesCalls();

      await elapse(14_000);
      expect(analysesCalls()).toBe(before);
      await elapse(1_000);
      await waitFor(() => expect(analysesCalls()).toBe(before + 1));
    });

    it('asks for the statistics once more when an analysis finishes, so the results show', async () => {
      projects = [study('p1', 'Skin Study')];
      // Les résultats n'existent qu'à partir de la TROISIÈME demande : la première est celle de la montée,
      // la deuxième celle de la relance qui tombe en même temps que l'analyse finit (elle ne voit rien
      // encore), la troisième celle que la fin de l'analyse provoque. Sans elle, la relance de l'étude
      // s'arrête avec l'analyse et la table garderait le compte d'avant.
      let served = 0;
      stats = {
        p1: () =>
          ++served < 3
            ? { total_datasets: 0, datasets_ready: 0, total_comparisons: 0 }
            : { total_comparisons: 4 },
      };
      analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.RUNNING)] };
      renderHome(appClient());
      await studiesTable();
      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Computing')).toBeInTheDocument());
      expect(served).toBe(1);

      analyses = { p1: [analysis('a1', 'p1', SelfServiceAnalysisStatus.DONE)] };
      await elapse(15_000);

      await waitFor(() => expect(within(rowOf('Skin Study')).getByText('Ready')).toBeInTheDocument());
      expect(within(rowOf('Skin Study')).getByText('4')).toBeInTheDocument();
      expect(served).toBe(3);
    });
  });
});

describe('HomePage — what the dashboard had and the home page does not', () => {
  it('drops the helix hero, the old KPI and plan cards and the quick actions, for one pulse band', async () => {
    projects = [study('p1', 'Skin Study')];
    renderHome();
    await studiesTable();

    // Les chiffres du compte reviennent en une seule bande animee, en tete (HomePulse).
    expect(document.querySelectorAll('[data-tour="home-pulse"]')).toHaveLength(1);
    expect(document.querySelector('[data-tour="dashboard-welcome"]')).toBeNull();
    expect(document.querySelector('[data-tour="dashboard-kpis"]')).toBeNull();
    expect(document.querySelector('[data-tour="dashboard-plan"]')).toBeNull();
    expect(screen.queryByText('My plan')).not.toBeInTheDocument();
    expect(screen.queryByText('Quick actions')).not.toBeInTheDocument();
    expect(screen.queryByText('Latest results')).not.toBeInTheDocument();
  });
});

describe('HomePage — the guided tour', () => {
  it('starts the dashboard tour', async () => {
    renderHome();
    await screen.findByText('No study yet');
    expect(useAutoTour).toHaveBeenCalledWith('dashboard');
  });

  it.each([
    ['an account with no study', [] as Project[]],
    ['an account with studies', [study('p1', 'Skin Study')]],
  ])('carries the anchor of the studies for %s, loaded or not', async (_label, items) => {
    projects = items;
    renderHome();
    // Dès le premier rendu (liste en route), puis une fois chargée : l'ancre ne dépend pas des données.
    expect(document.querySelector('[data-tour="home-studies"]')).not.toBeNull();
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/projects/', expect.anything()));
    await waitFor(() => expect(screen.queryByText('Loading studies…')).not.toBeInTheDocument());
    expect(document.querySelector('[data-tour="home-studies"]')).not.toBeNull();
  });
});
