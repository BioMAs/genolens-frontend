/**
 * La nouvelle analyse sur une page : trois blocs visibles d'un coup — les comptes, les échantillons
 * et leurs groupes, les comparaisons — et un bouton « Start the analysis », à la place de
 * l'assistant en six écrans.
 *
 * Les hooks de données sont réels ; `api` est simulé et routé par URL, comme un petit serveur : un
 * fichier envoyé devient un jeu prêt (READY) de l'étude qui l'a reçu. Les requêtes de la page sont
 * comparées, champ par champ, à celles que l'ancien assistant (`StepUploadFiles`, `StepLaunch`,
 * retiré depuis) envoyait pour les mêmes entrées, relevées avant son retrait : la page change la
 * mise en page, pas ce qui part au serveur.
 *
 * Le troisième mode des comparaisons, « Several factors », est en bas : la requête ne porte que
 * les données du mode actif, et sans le module scientifique le mode est verrouillé. Le module est
 * simulé (`useModuleAccess`), ainsi que la vérification du serveur (`useDesignCheck`), que
 * `design/DesignBuilder.test.tsx` couvre.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NewAnalysisPage from '@/components/new-analysis/NewAnalysisPage';
import { buildLaunchParams } from '@/components/new-analysis/launchParams';
import {
  DEFAULT_DESEQ2_PARAMS,
  DEFAULT_ENRICHMENT,
} from '@/components/new-analysis/methodDefaults';
import api from '@/utils/api';
import {
  DatasetStatus,
  DatasetType,
  type Dataset,
  type DesignCheck,
  type DesignSpec,
  type Project,
} from '@/types';
import type { ComparisonsMode } from '@/components/new-analysis/ComparisonsInput';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/new',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

// La bibliothèque de figures du contrôle qualité n'a rien à faire ici : un témoin suffit.
jest.mock('@/components/QCDashboard', () => ({
  __esModule: true,
  default: () => <div data-testid="qc-dashboard" />,
}));

// Le module scientifique : accordé par défaut, retiré par les tests du verrou.
jest.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useModuleAccess } = require('@/hooks/useModuleAccess') as { useModuleAccess: jest.Mock };

// La lecture du plan par le serveur : toujours « ok », avec les niveaux de la feuille.
jest.mock('@/hooks/useDesignCheck', () => ({ useDesignCheck: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useDesignCheck } = require('@/hooks/useDesignCheck') as { useDesignCheck: jest.Mock };

// Les comparaisons peuvent être remplacées par un témoin : il rapporte au gré du test, y compris ce
// qu'un vrai ComparisonsInput ne ferait pas (un plan signalé après avoir quitté le mode).
type ComparisonsProps = React.ComponentProps<typeof import('@/components/new-analysis/ComparisonsInput').default>;
let mockComparisonsStub: ((props: ComparisonsProps) => React.ReactElement) | null = null;
jest.mock('@/components/new-analysis/ComparisonsInput', () => {
  const actual = jest.requireActual('@/components/new-analysis/ComparisonsInput');
  const react = jest.requireActual('react');
  return {
    __esModule: true,
    ...actual,
    default: (props: ComparisonsProps) =>
      mockComparisonsStub ? mockComparisonsStub(props) : react.createElement(actual.default, props),
  };
});

// ── Le petit serveur ─────────────────────────────────────────────────────────

const NOW = '2026-11-20T00:00:00Z';

const projectOf = (id: string, name: string): Project => ({
  id,
  name,
  description: '',
  owner_id: 'u1',
  species: null,
  created_at: NOW,
  updated_at: NOW,
});

const SHEET = {
  columns: ['sample_id', 'condition'],
  data: [
    { sample_id: 'S1', condition: 'KO' },
    { sample_id: 'S2', condition: 'KO' },
    { sample_id: 'S3', condition: 'WT' },
    { sample_id: 'S4', condition: 'WT' },
  ],
  total_rows: 4,
  returned_rows: 4,
};

/** L'identifiant que le serveur donne à chaque sorte de fichier. */
const UPLOAD_IDS: Record<string, string> = {
  [DatasetType.MATRIX]: 'matrix-ds',
  [DatasetType.METADATA_SAMPLE]: 'samples-ds',
  [DatasetType.METADATA_CONTRAST]: 'contrast-ds',
};

const GEO_SEARCH = {
  total: 1,
  ids: ['1'],
  datasets: [
    {
      uid: '1',
      accession: 'GSE100',
      title: 'Liver regeneration time course',
      summary: '',
      organism: 'Homo sapiens',
      samples_n: 6,
      platform: '',
      type: '',
      pub_date: '',
      geo_link: 'https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE100',
    },
  ],
  query: 'liver',
  db: 'gds',
};

let projects: Project[];
/** Les séries que la recherche GEO renvoie ; remplacées par le test de l'espèce. */
let geoSearch: typeof GEO_SEARCH;
let datasets: Dataset[];
/** La réponse à `POST /projects/` ; remplacée par un test d'échec. */
let createProject: (body: { name: string }) => Promise<{ data: Project }>;

const datasetOf = (id: string, type: DatasetType, projectId: string): Dataset => ({
  id,
  project_id: projectId,
  name: `${id}.tsv`,
  type,
  status: DatasetStatus.READY,
  created_at: NOW,
  updated_at: NOW,
});

function routeApi() {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/projects/') {
      return { data: { items: projects, total: projects.length, page: 1, page_size: 100 } };
    }
    const project = projects.find((p) => url === `/projects/${p.id}`);
    if (project) return { data: project };
    const listed = url.match(/^\/datasets\/project\/(.+)$/);
    if (listed) return { data: datasets.filter((d) => d.project_id === listed[1]) };
    if (url === '/integrations/geo/search') return { data: geoSearch };
    throw new Error(`unexpected GET ${url}`);
  });
  mockApi.post.mockImplementation(async (url: string, body?: unknown) => {
    if (url === '/projects/') return createProject(body as { name: string });
    if (url === '/datasets/upload') {
      const form = body as FormData;
      const type = String(form.get('dataset_type')) as DatasetType;
      const id = UPLOAD_IDS[type];
      datasets.push(datasetOf(id, type, String(form.get('project_id'))));
      return { data: { dataset_id: id, message: 'ok', status: 'PENDING' } };
    }
    if (/^\/datasets\/[^/]+\/query$/.test(url)) return { data: SHEET };
    if (url === '/datasets/import-from-geo') {
      const { project_id: projectId } = body as { project_id: string };
      datasets.push(
        datasetOf('geo-matrix', DatasetType.MATRIX, projectId),
        datasetOf('geo-samples', DatasetType.METADATA_SAMPLE, projectId)
      );
      return {
        data: {
          matrix_dataset_id: 'geo-matrix',
          samples_dataset_id: 'geo-samples',
          status: 'PENDING',
          message: 'ok',
        },
      };
    }
    if (url === '/analyses') {
      return { data: { id: 'analysis-1', project_id: (body as { project_id: string }).project_id } };
    }
    throw new Error(`unexpected POST ${url}`);
  });
}

const SHEET_COLUMNS: DesignCheck['columns'] = [
  { column: 'condition', levels: ['KO', 'WT'], n_missing: 0, numeric: false },
  { column: 'batch', levels: ['b1', 'b2'], n_missing: 0, numeric: false },
];

/** Ce que le serveur répondrait au plan : valide, avec les niveaux de la feuille. */
function designCheckOf(spec: DesignSpec): DesignCheck {
  return {
    sample_id_column: 'sample_id',
    columns: SHEET_COLUMNS,
    cells: [],
    formula: '~ batch + condition',
    adjusted_for: spec.factors.filter((f) => f.role !== 'studied').map((f) => f.column),
    n_samples: 4,
    residual_df: 2,
    excluded_samples: [],
    contrasts: spec.contrasts.map((c) => ({
      name: c.name,
      label: c.name,
      estimable: true,
      n_test: 2,
      n_ref: 2,
    })),
    problems: [],
    ok: true,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  mockComparisonsStub = null;
  useModuleAccess.mockReturnValue({
    skin: false,
    targets: false,
    science: true,
    report: false,
    ai: false,
    loaded: true,
  });
  useDesignCheck.mockImplementation(({ spec }: { spec: DesignSpec }) => ({
    check: designCheckOf(spec),
    isChecking: false,
    error: null,
    refetch: jest.fn(),
  }));
  projects = [projectOf('p1', 'Skin Study'), projectOf('p2', 'Liver Study')];
  geoSearch = GEO_SEARCH;
  datasets = [];
  createProject = async ({ name }) => {
    const created = projectOf('p-new', name);
    projects.push(created);
    return { data: created };
  };
  routeApi();
});

// ── Outils ───────────────────────────────────────────────────────────────────

function withClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

function renderPage(projectId?: string) {
  return render(withClient(<NewAnalysisPage projectId={projectId} />));
}

/** Un bloc de la page, par son titre (le `<fieldset>` qu'il nomme). */
const block = (name: string) => screen.getByRole('group', { name });

function chooseFile(container: HTMLElement, fileName: string, content = 'gene_id\tS1\nG1\t10\n') {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input here');
  fireEvent.change(input, { target: { files: [new File([content], fileName)] } });
}

/** Ouvre le Select dont le déclencheur affiche `triggerText`, puis choisit `option`. */
function choose(container: HTMLElement, triggerText: string, option: string) {
  fireEvent.click(within(container).getByRole('button', { name: new RegExp(`^${triggerText}`) }));
  fireEvent.click(within(container).getByText(option, { selector: 'div' }));
}

/**
 * Construit KO_vs_WT dans le constructeur de comparaisons qui vit dans `container`.
 *
 * Le constructeur remet ses lignes à zéro dans un effet, juste après avoir choisi sa colonne ; cet
 * effet passe par l'ordonnanceur de React, hors de `act`. Un choix fait avant lui serait effacé :
 * chaque choix est donc vérifié (le déclencheur affiche la condition) et refait s'il a sauté.
 */
async function buildComparisons(container: HTMLElement) {
  await within(container).findByText(/conditions detected/);
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
  await waitFor(() => {
    if (!within(container).queryByRole('button', { name: /^KO/ })) choose(container, 'Test…', 'KO');
    if (!within(container).queryByRole('button', { name: /^WT/ })) {
      choose(container, 'Reference…', 'WT');
    }
    expect(within(container).getByRole('button', { name: /use these comparisons/i })).toBeEnabled();
  });
  fireEvent.click(within(container).getByRole('button', { name: /use these comparisons/i }));
}

/** Remplit la page : comptes, feuille d'échantillons, comparaisons construites, nom. */
async function fillPage(analysisName = 'KO vs WT') {
  chooseFile(block('Your counts'), 'counts.tsv');
  await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
  chooseFile(block('Samples and groups'), 'samples.tsv', 'sample_id\tcondition\nS1\tKO\n');
  await waitFor(() => expect(block('Comparisons')).toBeEnabled());
  await buildComparisons(block('Comparisons'));
  await within(block('Comparisons')).findByText('Contrast File');
  fireEvent.change(screen.getByLabelText('Analysis name'), { target: { value: analysisName } });
}

/** Retient la réponse aux `POST url` jusqu'à `release()` : l'envoi est parti, le serveur se tait. */
function holdReplies(url: string) {
  const route = mockApi.post.getMockImplementation()!;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  mockApi.post.mockImplementation(async (called: string, body?: unknown) => {
    if (called === url) await gate;
    return route(called, body);
  });
  return () => release();
}

/** Cherche dans GEO depuis le premier bloc et importe la première série trouvée. */
async function importFromGeo() {
  fireEvent.click(within(block('Your counts')).getByRole('button', { name: /Import from GEO/ }));
  fireEvent.change(screen.getByPlaceholderText(/breast cancer RNA-seq/), { target: { value: 'liver' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('button', { name: /Import$/ }));
}

const postsTo = (url: string) => mockApi.post.mock.calls.filter(([called]) => called === url);

function readText(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

/** Les envois de fichiers, lisibles : chaque champ du formulaire, le fichier par son nom et son texte. */
async function uploadsSent() {
  return Promise.all(
    postsTo('/datasets/upload').map(async ([url, form, config]) => ({
      url,
      config,
      fields: await Promise.all(
        Array.from((form as FormData).entries()).map(async ([key, value]) => [
          key,
          typeof value === 'string'
            ? value
            : { name: (value as File).name, type: value.type, text: await readText(value) },
        ])
      ),
    }))
  );
}

/** Un envoi de fichier tel que `uploadsSent` le relit : le fichier, puis les champs du formulaire. */
const uploadRequest = (
  file: { name: string; type: string; text: string },
  name: string,
  datasetType: DatasetType,
  projectId = 'p1'
) => ({
  url: '/datasets/upload',
  config: { headers: { 'Content-Type': 'multipart/form-data' } },
  fields: [
    ['file', file],
    ['name', name],
    ['dataset_type', datasetType],
    ['project_id', projectId],
  ],
});

// ── La page ──────────────────────────────────────────────────────────────────

describe('NewAnalysisPage — one page in three blocks', () => {
  it('shows the three blocks at once, the last two inactive until a count table is in', async () => {
    renderPage('p1');
    const steps = screen.getByRole('list', { name: 'New analysis' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(steps)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent)
    ).toEqual(['Your counts', 'Samples and groups', 'Comparisons']);

    expect(block('Your counts')).toBeEnabled();
    expect(block('Samples and groups')).toBeDisabled();
    expect(block('Comparisons')).toBeDisabled();
    // Transcriptomique seule : plus d'étape de type de données.
    expect(screen.queryByText('Proteomics')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start the analysis' })).toBeEnabled();

    chooseFile(block('Your counts'), 'counts.tsv');
    await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
    expect(block('Comparisons')).toBeDisabled();
  });

  it('Start the analysis without a file focuses the count table and says what is missing', async () => {
    renderPage('p1');
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    expect(await within(block('Your counts')).findByText('Add a count table first')).toBeInTheDocument();
    expect(within(block('Your counts')).getByRole('button', { name: 'Choose file' })).toHaveFocus();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('sends, for the same inputs, the parameters buildLaunchParams gives', async () => {
    renderPage('p1');
    await fillPage();

    // Réglages repliés : l'espèce et la méthode, changées.
    fireEvent.change(screen.getByDisplayValue('Homo sapiens (Human)'), { target: { value: 'mouse' } });
    fireEvent.change(screen.getByDisplayValue('All three, DESeq2 decides (recommended)'), {
      target: { value: 'deseq2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const [, body] = postsTo('/analyses')[0] as [string, { params: unknown }];
    expect(body.params).toEqual({
      ...buildLaunchParams({ ...DEFAULT_DESEQ2_PARAMS, de_method: 'deseq2' }, DEFAULT_ENRICHMENT, 'mouse'),
      condition_column: 'condition',
    });
  });

  it('folds the method settings away by default', () => {
    renderPage('p1');
    const settings = screen.getByText('Method settings').closest('details');
    expect(settings).not.toBeNull();
    expect(settings).not.toHaveAttribute('open');
  });
});

// ── R90 : l'étude ────────────────────────────────────────────────────────────

describe('NewAnalysisPage — the study (R90)', () => {
  it('pre-selects the study named by ?project=', async () => {
    renderPage('p1');
    await screen.findByRole('option', { name: 'Liver Study' });
    expect(screen.getByRole('combobox', { name: 'Study' })).toHaveValue('p1');
  });

  it('creates nothing on page load, even with a name typed', async () => {
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    fireEvent.change(screen.getByLabelText('New study name'), { target: { value: 'Liver time course' } });
    // Le temps qu'une création éventuelle parte.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(postsTo('/projects/')).toHaveLength(0);
  });

  it('uploads into the chosen study without creating one', async () => {
    renderPage('p1');
    chooseFile(block('Your counts'), 'counts.tsv');
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    expect((postsTo('/datasets/upload')[0][1] as FormData).get('project_id')).toBe('p1');
    expect(postsTo('/projects/')).toHaveLength(0);
  });

  it('creates the new study when the first file is chosen, then uploads into it', async () => {
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    fireEvent.change(screen.getByLabelText('New study name'), { target: { value: 'Liver time course' } });
    chooseFile(block('Your counts'), 'counts.tsv');

    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    expect(postsTo('/projects/')).toEqual([['/projects/', { name: 'Liver time course', description: '' }]]);
    const [createOrder, uploadOrder] = mockApi.post.mock.invocationCallOrder;
    expect(mockApi.post.mock.calls[0][0]).toBe('/projects/');
    expect(createOrder).toBeLessThan(uploadOrder);
    expect((postsTo('/datasets/upload')[0][1] as FormData).get('project_id')).toBe('p-new');
    // L'étude créée est désormais celle de la page, et ne se recrée pas au fichier suivant.
    await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
    chooseFile(block('Samples and groups'), 'samples.tsv');
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(2));
    expect(postsTo('/projects/')).toHaveLength(1);
    expect((postsTo('/datasets/upload')[1][1] as FormData).get('project_id')).toBe('p-new');
  });

  it('creates the new study when a GEO import starts, then imports into it', async () => {
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    fireEvent.change(screen.getByLabelText('New study name'), { target: { value: 'Liver time course' } });
    fireEvent.click(within(block('Your counts')).getByRole('button', { name: /Import from GEO/ }));
    fireEvent.change(screen.getByPlaceholderText(/breast cancer RNA-seq/), { target: { value: 'liver' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    // Chercher ne crée rien : seule l'importation le fait.
    const importButton = await screen.findByRole('button', { name: /Import$/ });
    expect(postsTo('/projects/')).toHaveLength(0);
    fireEvent.click(importButton);

    await waitFor(() => expect(postsTo('/datasets/import-from-geo')).toHaveLength(1));
    expect(postsTo('/projects/')).toHaveLength(1);
    expect(postsTo('/datasets/import-from-geo')[0][1]).toEqual({
      project_id: 'p-new',
      accession: 'GSE100',
      organism: 'human',
    });
    const calls = mockApi.post.mock.calls.map(([url]) => url);
    expect(calls.indexOf('/projects/')).toBeLessThan(calls.indexOf('/datasets/import-from-geo'));
    // Les deux fichiers arrivent ensemble : les blocs suivants s'ouvrent.
    await waitFor(() => expect(block('Comparisons')).toBeEnabled());
  });

  it('shows a creation failure inline and does not upload', async () => {
    createProject = async () => {
      throw {
        isAxiosError: true,
        response: {
          status: 403,
          data: { detail: { error: 'project_limit_reached', current_count: 3, max_projects: 3 } },
        },
      };
    };
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    fireEvent.change(screen.getByLabelText('New study name'), { target: { value: 'Liver time course' } });
    chooseFile(block('Your counts'), 'counts.tsv');

    const alert = await within(block('Your counts')).findByRole('alert');
    expect(alert).toHaveTextContent('Project limit reached (3/3)');
    expect(within(alert).getByRole('link', { name: /Upgrade Plan/ })).toHaveAttribute('href', '/pricing');
    expect(postsTo('/datasets/upload')).toHaveLength(0);
    expect(block('Samples and groups')).toBeDisabled();
  });

  it('says so when the study cannot be created for another reason', async () => {
    createProject = async () => {
      throw new Error('Network Error');
    };
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    fireEvent.change(screen.getByLabelText('New study name'), { target: { value: 'Liver time course' } });
    chooseFile(block('Your counts'), 'counts.tsv');

    expect(await within(block('Your counts')).findByRole('alert')).toHaveTextContent(
      'Could not create the study. Please try again.'
    );
    expect(postsTo('/datasets/upload')).toHaveLength(0);
  });

  it('asks for a name before creating a study, and sends nothing', async () => {
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    chooseFile(block('Your counts'), 'counts.tsv');

    expect(await within(block('Your counts')).findByRole('alert')).toHaveTextContent(
      'Name the new study first'
    );
    expect(screen.getByLabelText('New study name')).toHaveFocus();
    expect(mockApi.post).not.toHaveBeenCalled();
  });
});

// ── R91 : les envois de fichiers ─────────────────────────────────────────────

describe('NewAnalysisPage — upload requests (R91)', () => {
  it('sends the count table, the sample sheet and the built comparisons as three uploads', async () => {
    renderPage('p1');
    await fillPage();
    expect(await uploadsSent()).toEqual([
      uploadRequest(
        { name: 'counts.tsv', type: '', text: 'gene_id\tS1\nG1\t10\n' },
        'Count Matrix',
        DatasetType.MATRIX
      ),
      uploadRequest(
        { name: 'samples.tsv', type: '', text: 'sample_id\tcondition\nS1\tKO\n' },
        'Sample Metadata',
        DatasetType.METADATA_SAMPLE
      ),
      uploadRequest(
        {
          name: 'contrasts.tsv',
          type: 'text/tab-separated-values',
          text: 'comparison\tcondition1\tcondition2\nKO_vs_WT\tKO\tWT\n',
        },
        'Contrast File',
        DatasetType.METADATA_CONTRAST
      ),
    ]);
  });

  it('sends an uploaded contrast file as one contrast upload', async () => {
    const contrast = 'comparison\tcondition1\tcondition2\nKO_vs_WT\tKO\tWT\n';
    renderPage('p1');
    chooseFile(block('Your counts'), 'counts.tsv');
    await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
    chooseFile(block('Samples and groups'), 'samples.tsv');
    await waitFor(() => expect(block('Comparisons')).toBeEnabled());
    mockApi.post.mockClear();
    fireEvent.click(
      within(block('Comparisons')).getByRole('button', { name: 'Upload a file' })
    );
    chooseFile(block('Comparisons'), 'contrasts.tsv', contrast);
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    expect(await uploadsSent()).toEqual([
      uploadRequest(
        { name: 'contrasts.tsv', type: '', text: contrast },
        'Contrast File',
        DatasetType.METADATA_CONTRAST
      ),
    ]);
  });
});

// ── R92 : le lancement ───────────────────────────────────────────────────────

describe('NewAnalysisPage — the launch (R92)', () => {
  it('sends the analysis request, then opens the study', async () => {
    renderPage('p1');
    await fillPage('KO vs WT');
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    expect(postsTo('/analyses')[0][1]).toEqual({
      project_id: 'p1',
      name: 'KO vs WT',
      data_type: 'transcriptomics',
      matrix_dataset_id: 'matrix-ds',
      samples_dataset_id: 'samples-ds',
      comparisons_dataset_id: 'contrast-ds',
      params: {
        design: 'auto',
        fdr: 0.05,
        min_log2fc: Math.log2(1.5),
        min_reads: 100_000,
        min_genes: 500,
        min_count: 10,
        min_reps: 'auto',
        threads: 1,
        de_method: 'all',
        enrichment_databases: null,
        enrichment_fdr: 0.05,
        species: 'human',
        condition_column: 'condition',
      },
    });
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/projects/p1'));
  });

  it('has no clustering settings any more', () => {
    renderPage('p1');
    expect(screen.queryByText(/clustering/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/linkage/i)).not.toBeInTheDocument();
  });

  it('asks for the analysis name last, and focuses it', async () => {
    renderPage('p1');
    await fillPage('');
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));
    expect(await screen.findByText('Name the analysis')).toBeInTheDocument();
    expect(screen.getByLabelText('Analysis name')).toHaveFocus();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('keeps the page and says why when the launch is refused', async () => {
    renderPage('p1');
    await fillPage();
    const route = mockApi.post.getMockImplementation();
    mockApi.post.mockImplementation(async (url: string, body?: unknown) => {
      if (url === '/analyses') throw { response: { data: { detail: 'No analysis left this month.' } } };
      return route!(url, body);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    expect(await screen.findByText('No analysis left this month.')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});

// ── R96 : l'étude se fige dès qu'un fichier part ─────────────────────────────

describe('NewAnalysisPage — the study freezes as soon as a file is sent (R96)', () => {
  it('locks the study while the upload is on its way: switching to another study cannot strand the file', async () => {
    const release = holdReplies('/datasets/upload');
    renderPage('p1');
    await screen.findByRole('option', { name: 'Liver Study' });
    const select = screen.getByRole('combobox', { name: 'Study' });
    chooseFile(block('Your counts'), 'counts.tsv');

    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    // Le serveur n'a pas encore répondu : le choix est déjà figé.
    await waitFor(() => expect(select).toBeDisabled());
    fireEvent.change(select, { target: { value: 'p2' } });
    expect(select).toHaveValue('p1');

    release();
    expect(await within(block('Your counts')).findByText('matrix-ds.tsv')).toBeInTheDocument();
    expect(select).toHaveValue('p1');
    await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
  });

  it('locks the created study while its first file uploads: New study… cannot strand the page', async () => {
    const release = holdReplies('/datasets/upload');
    renderPage();
    await screen.findByRole('option', { name: 'Skin Study' });
    fireEvent.change(screen.getByLabelText('New study name'), { target: { value: 'Liver time course' } });
    chooseFile(block('Your counts'), 'counts.tsv');

    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    const select = screen.getByRole('combobox', { name: 'Study' });
    await waitFor(() => expect(select).toBeDisabled());
    fireEvent.change(select, { target: { value: '__new__' } });
    expect(screen.queryByLabelText('New study name')).not.toBeInTheDocument();

    release();
    await within(block('Your counts')).findByText('matrix-ds.tsv');
    await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
    chooseFile(block('Samples and groups'), 'samples.tsv');
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(2));
    expect((postsTo('/datasets/upload')[1][1] as FormData).get('project_id')).toBe('p-new');
    expect(postsTo('/projects/')).toHaveLength(1);
  });

  it('locks the study while a GEO import is on its way', async () => {
    const release = holdReplies('/datasets/import-from-geo');
    renderPage('p1');
    await screen.findByRole('option', { name: 'Liver Study' });
    await importFromGeo();

    await waitFor(() => expect(postsTo('/datasets/import-from-geo')).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Study' })).toBeDisabled());

    release();
    await waitFor(() => expect(block('Comparisons')).toBeEnabled());
    expect(screen.getByRole('combobox', { name: 'Study' })).toHaveValue('p1');
  });
});

// ── R97 : l'espèce en vue ────────────────────────────────────────────────────

describe('NewAnalysisPage — species (R97)', () => {
  it('shows Species in the Comparisons block, outside the folded method settings', () => {
    renderPage('p1');
    const species = within(block('Comparisons')).getByRole('combobox', { name: 'Species' });
    expect(species).toHaveValue('human');
    expect(species.closest('details')).toBeNull();
    expect(screen.getByText('Method settings').closest('details')).not.toHaveAttribute('open');
    // Une seule commande d'espèce sur la page.
    expect(screen.getAllByDisplayValue('Homo sapiens (Human)')).toHaveLength(1);
  });

  it('takes the species from a GEO import, lets the user change it, and launches with it', async () => {
    geoSearch = {
      ...GEO_SEARCH,
      datasets: [{ ...GEO_SEARCH.datasets[0], accession: 'GSE200', organism: 'Mus musculus' }],
    };
    renderPage('p1');
    await importFromGeo();

    const species = within(block('Comparisons')).getByRole('combobox', { name: 'Species' });
    await waitFor(() => expect(species).toHaveValue('mouse'));
    expect(postsTo('/datasets/import-from-geo')[0][1]).toMatchObject({ organism: 'mouse' });

    await waitFor(() => expect(block('Comparisons')).toBeEnabled());
    fireEvent.change(species, { target: { value: 'rat' } });
    expect(species).toHaveValue('rat');
    fireEvent.change(species, { target: { value: 'mouse' } });

    await buildComparisons(block('Comparisons'));
    await within(block('Comparisons')).findByText('Contrast File');
    fireEvent.change(screen.getByLabelText('Analysis name'), { target: { value: 'KO vs WT' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));
    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    expect((postsTo('/analyses')[0][1] as { params: { species: string } }).params.species).toBe('mouse');
  });
});

// ── R99 : un refus de lancement se lit, quelle que soit sa forme ──────────────

describe('NewAnalysisPage — launch refusals of any shape (R99)', () => {
  it.each([
    [
      'a 403 whose detail is an object',
      {
        response: {
          status: 403,
          data: {
            detail: {
              error: 'license_expired',
              expires_at: null,
              message: 'Your GenoLens application license has expired or is not configured.',
            },
          },
        },
      },
      'Your GenoLens application license has expired or is not configured.',
    ],
    [
      'a 422 whose detail is a list',
      {
        response: {
          status: 422,
          data: {
            detail: [
              { loc: ['body', 'name'], msg: 'Field required', type: 'missing' },
              { loc: ['body', 'params'], msg: 'Input should be a valid dictionary', type: 'dict_type' },
            ],
          },
        },
      },
      'Field required; Input should be a valid dictionary',
    ],
    [
      'an object detail without a message',
      { response: { status: 403, data: { detail: { error: 'something_else' } } } },
      'Failed to launch analysis. Please try again.',
    ],
  ])('shows %s as text, without crashing', async (_label, refusal, text) => {
    renderPage('p1');
    await fillPage();
    const route = mockApi.post.getMockImplementation()!;
    mockApi.post.mockImplementation(async (url: string, body?: unknown) => {
      if (url === '/analyses') throw refusal;
      return route(url, body);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start the analysis' })).toBeEnabled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});

// ── Les comparaisons à plusieurs facteurs ─────────────────────────────────────

/** Les comptes et la feuille sont reçus ; le bloc des comparaisons est ouvert. */
async function sendFiles() {
  chooseFile(block('Your counts'), 'counts.tsv');
  await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
  chooseFile(block('Samples and groups'), 'samples.tsv', 'sample_id\tcondition\nS1\tKO\n');
  await waitFor(() => expect(block('Comparisons')).toBeEnabled());
}

const comparisonsMode = (name: string) =>
  within(block('Comparisons')).getByRole('button', { name });

/** Plusieurs facteurs : `condition` étudiée, `batch` corrigée, un contraste (KO vs WT). */
async function buildDesign() {
  fireEvent.click(comparisonsMode('Several factors'));
  const comparisons = block('Comparisons');
  fireEvent.change(await within(comparisons).findByLabelText('Role of condition'), {
    target: { value: 'studied' },
  });
  fireEvent.change(within(comparisons).getByLabelText('Role of batch'), {
    target: { value: 'covariate' },
  });
  fireEvent.click(within(comparisons).getByRole('button', { name: 'Add these contrasts' }));
}

/** `buildDesign`, for a page that already holds built comparisons. */
const buildDesignOver = buildDesign;

const nameAndStart = (analysisName = 'Design run') => {
  fireEvent.change(screen.getByLabelText('Analysis name'), { target: { value: analysisName } });
  fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));
};

/** Le corps de la requête de lancement. */
const launched = () =>
  postsTo('/analyses')[0][1] as {
    comparisons_dataset_id?: string;
    params: { design_spec?: DesignSpec; condition_column?: string | null; design?: string };
  };

describe('NewAnalysisPage — comparing several factors', () => {
  it('can start with a design and no contrast file', async () => {
    renderPage('p1');
    await sendFiles();
    await buildDesign();
    nameAndStart();

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const body = launched();
    // The sheet lists KO first, but WT is the control: it is the reference, and KO is tested.
    expect(body.params.design_spec).toMatchObject({
      version: 1,
      factors: [
        { column: 'condition', role: 'studied', reference: 'WT' },
        { column: 'batch', role: 'covariate' },
      ],
      contrasts: [{ kind: 'pairwise', test: { condition: 'KO' }, reference: { condition: 'WT' } }],
    });
    expect('comparisons_dataset_id' in body).toBe(false);
    expect('condition_column' in body.params).toBe(false);
    // No contrast file was ever made: the only uploads are the counts and the sheet.
    expect(postsTo('/datasets/upload')).toHaveLength(2);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/projects/p1'));
  });

  it('asks for a design, not for a contrast file, and points at the comparisons', async () => {
    renderPage('p1');
    await sendFiles();
    fireEvent.click(comparisonsMode('Several factors'));
    nameAndStart();

    expect(
      await within(block('Comparisons')).findByText(
        'Set up a valid design with at least one contrast first',
      ),
    ).toBeInTheDocument();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('is locked without the scientific module: no builder, no check, nothing to start with', async () => {
    useModuleAccess.mockReturnValue({
      skin: false,
      targets: false,
      science: false,
      report: false,
      ai: false,
      loaded: true,
    });
    renderPage('p1');
    await sendFiles();
    fireEvent.click(comparisonsMode('Several factors'));

    expect(
      within(block('Comparisons')).getByRole('heading', { name: 'Multi-factor designs' }),
    ).toBeInTheDocument();
    expect(useDesignCheck).not.toHaveBeenCalled();

    nameAndStart();
    expect(
      await within(block('Comparisons')).findByText('Multi-factor designs need the scientific module'),
    ).toBeInTheDocument();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('leaves the single-factor modes open without the module', async () => {
    useModuleAccess.mockReturnValue({
      skin: false,
      targets: false,
      science: false,
      report: false,
      ai: false,
      loaded: true,
    });
    renderPage('p1');
    await fillPage();
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    expect(launched().comparisons_dataset_id).toBe('contrast-ds');
  });

  it('sends only the design after a design is built over built comparisons', async () => {
    renderPage('p1');
    await fillPage();
    // The default builder already produced a contrast file; the user changes their mind.
    await buildDesign();
    nameAndStart('Design run');

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const body = launched();
    expect(body.params.design_spec).toBeDefined();
    expect('comparisons_dataset_id' in body).toBe(false);
    expect('condition_column' in body.params).toBe(false);
  });

  it('sends only the comparisons after a design is built, then the mode is switched back', async () => {
    renderPage('p1');
    await sendFiles();
    await buildDesign();

    fireEvent.click(comparisonsMode('Build'));
    await buildComparisons(block('Comparisons'));
    await within(block('Comparisons')).findByText('Contrast File');
    nameAndStart('KO vs WT');

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const body = launched();
    expect(body.comparisons_dataset_id).toBe('contrast-ds');
    expect(body.params.condition_column).toBe('condition');
    expect('design_spec' in body.params).toBe(false);
  });

  it('does not launch the design that was left behind', async () => {
    renderPage('p1');
    await sendFiles();
    await buildDesign();
    fireEvent.click(comparisonsMode('Build'));
    nameAndStart();

    expect(
      await within(block('Comparisons')).findByText('Choose the comparisons first'),
    ).toBeInTheDocument();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('keeps the built comparisons when the user looks at Several factors and comes back', async () => {
    renderPage('p1');
    await fillPage();
    fireEvent.click(comparisonsMode('Several factors'));
    fireEvent.click(comparisonsMode('Build'));

    // The contrast file the builder wrote is still the user's choice.
    expect(within(block('Comparisons')).getByText('Contrast File')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const body = launched();
    expect(body.comparisons_dataset_id).toBe('contrast-ds');
    expect(body.params.condition_column).toBe('condition');
    expect('design_spec' in body.params).toBe(false);
  });

  it('keeps the built comparisons when Several factors is only looked at, locked', async () => {
    useModuleAccess.mockReturnValue({
      skin: false,
      targets: false,
      science: false,
      report: false,
      ai: false,
      loaded: true,
    });
    renderPage('p1');
    await fillPage();
    fireEvent.click(comparisonsMode('Several factors'));
    expect(
      within(block('Comparisons')).getByRole('heading', { name: 'Multi-factor designs' }),
    ).toBeInTheDocument();
    fireEvent.click(comparisonsMode('Build'));

    expect(within(block('Comparisons')).getByText('Contrast File')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    expect(launched().comparisons_dataset_id).toBe('contrast-ds');
  });

  it('sends the comparisons that were built, not the design, once back from Several factors', async () => {
    renderPage('p1');
    await fillPage();
    await buildDesignOver();
    fireEvent.click(comparisonsMode('Build'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const body = launched();
    expect(body.comparisons_dataset_id).toBe('contrast-ds');
    expect('design_spec' in body.params).toBe(false);
  });

  it('still forgets the built comparisons when the user moves between Build and Upload a file', async () => {
    renderPage('p1');
    await fillPage();
    fireEvent.click(comparisonsMode('Upload a file'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    expect(
      await within(block('Comparisons')).findByText('Choose the comparisons first'),
    ).toBeInTheDocument();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('says the design is being checked, rather than asking for one, while the check is on its way', async () => {
    useDesignCheck.mockImplementation(() => ({
      check: undefined,
      isChecking: true,
      error: null,
      refetch: jest.fn(),
    }));
    renderPage('p1');
    await sendFiles();
    fireEvent.click(comparisonsMode('Several factors'));
    nameAndStart();

    expect(
      await within(block('Comparisons')).findByText('The design is being checked…'),
    ).toBeInTheDocument();
    expect(
      within(block('Comparisons')).queryByText('Set up a valid design with at least one contrast first'),
    ).not.toBeInTheDocument();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('asks for a design again once the check is back and found nothing to launch', async () => {
    let checking = true;
    useDesignCheck.mockImplementation(({ spec }: { spec: DesignSpec }) => ({
      check: checking ? undefined : designCheckOf(spec),
      isChecking: checking,
      error: null,
      refetch: jest.fn(),
    }));
    const { rerender } = renderPage('p1');
    await sendFiles();
    fireEvent.click(comparisonsMode('Several factors'));
    nameAndStart();
    expect(
      await within(block('Comparisons')).findByText('The design is being checked…'),
    ).toBeInTheDocument();

    checking = false;
    rerender(withClient(<NewAnalysisPage projectId="p1" />));
    expect(
      await within(block('Comparisons')).findByText(
        'Set up a valid design with at least one contrast first',
      ),
    ).toBeInTheDocument();
  });

  it('does not show the lock before the plan is known, and does not call the API', async () => {
    useModuleAccess.mockReturnValue({
      skin: false,
      targets: false,
      science: false,
      report: false,
      ai: false,
      loaded: false,
    });
    renderPage('p1');
    await sendFiles();
    fireEvent.click(comparisonsMode('Several factors'));

    expect(
      within(block('Comparisons')).queryByRole('heading', { name: 'Multi-factor designs' }),
    ).not.toBeInTheDocument();
    expect(useDesignCheck).not.toHaveBeenCalled();

    nameAndStart();
    expect(
      await within(block('Comparisons')).findByText(
        'Your access to multi-factor designs is still being checked',
      ),
    ).toBeInTheDocument();
    expect(
      within(block('Comparisons')).queryByText('Multi-factor designs need the scientific module'),
    ).not.toBeInTheDocument();
    expect(postsTo('/analyses')).toHaveLength(0);
  });

  it('hides the design formula in design mode, and sends the default one', async () => {
    renderPage('p1');
    await sendFiles();
    const settings = screen.getByText('Method settings').closest('details') as HTMLElement;
    fireEvent.click(within(settings).getByText('Method settings'));
    // A formula chosen for the single-factor modes...
    fireEvent.change(within(settings).getByDisplayValue('Auto-detect'), {
      target: { value: 'condition' },
    });
    expect(within(settings).getByText('Design formula')).toBeInTheDocument();

    await buildDesign();
    // ...is no longer on offer, and does not ride along unseen.
    expect(within(settings).queryByText('Design formula')).not.toBeInTheDocument();
    nameAndStart();
    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    expect(launched().params.design).toBe('auto');
  });

  // What the page does with the inputs' reports, independent of what the real input reports.
  describe('with an input that reports what it likes', () => {
    const DESIGN: DesignSpec = {
      version: 1,
      factors: [
        { column: 'condition', role: 'studied', reference: 'KO' },
        { column: 'batch', role: 'covariate' },
      ],
      contrasts: [
        {
          name: 'WT_vs_KO',
          kind: 'pairwise',
          test: { condition: 'WT' },
          reference: { condition: 'KO' },
        },
      ],
    };

    /**
     * Le témoin : un bouton par rapport possible. Le fichier de contrastes qu'il annonce est déjà
     * sur le serveur, prêt : la page n'attend pas sa lecture pour lancer.
     */
    const useStub = () => {
      datasets.push(datasetOf('contrast-ds', DatasetType.METADATA_CONTRAST, 'p1'));
      mockComparisonsStub = (props) => (
        <div>
          {(['builder', 'upload', 'design'] as ComparisonsMode[]).map((mode) => (
            <button key={mode} type="button" onClick={() => props.onModeChange(mode)}>
              {`mode ${mode}`}
            </button>
          ))}
          <button type="button" onClick={() => props.onDesign(DESIGN)}>
            report design
          </button>
          <button type="button" onClick={() => props.onBuilt('contrast-ds', 'condition')}>
            report contrasts
          </button>
        </div>
      );
    };
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

    it('ignores a design reported outside the Several factors mode', async () => {
      useStub();
      renderPage('p1');
      await sendFiles();

      press('mode design');
      press('report design');
      // Back to the single-factor modes without the input withdrawing the design...
      press('mode builder');
      // ...and a design that is reported late, once the mode has gone.
      press('report design');
      press('report contrasts');
      nameAndStart('KO vs WT');

      await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
      const body = launched();
      expect(body.comparisons_dataset_id).toBe('contrast-ds');
      expect('design_spec' in body.params).toBe(false);
    });

    it('ignores contrasts reported in the Several factors mode', async () => {
      useStub();
      renderPage('p1');
      await sendFiles();

      press('mode design');
      // A contrast file arriving late (an upload that finished after the switch).
      press('report contrasts');
      press('report design');
      nameAndStart('Design run');

      await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
      const body = launched();
      expect(body.params.design_spec).toEqual(DESIGN);
      expect('comparisons_dataset_id' in body).toBe(false);
      expect('condition_column' in body.params).toBe(false);
    });

    it('does not start on contrasts alone in the Several factors mode', async () => {
      useStub();
      renderPage('p1');
      await sendFiles();

      press('mode design');
      press('report contrasts');
      nameAndStart('Design run');

      expect(
        await within(block('Comparisons')).findByText(
          'Set up a valid design with at least one contrast first',
        ),
      ).toBeInTheDocument();
      expect(postsTo('/analyses')).toHaveLength(0);
    });
  });
});
