/**
 * La nouvelle analyse sur une page : trois blocs visibles d'un coup — les comptes, les échantillons
 * et leurs groupes, les comparaisons — et un bouton « Start the analysis », à la place de
 * l'assistant en six écrans.
 *
 * Les hooks de données sont réels ; `api` est simulé et routé par URL, comme un petit serveur : un
 * fichier envoyé devient un jeu prêt (READY) de l'étude qui l'a reçu. Les requêtes de la page sont
 * comparées à celles de l'assistant actuel (`StepUploadFiles`, `StepLaunch`) rendu avec les mêmes
 * entrées : la page change la mise en page, pas ce qui part au serveur.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NewAnalysisPage from '@/components/new-analysis/NewAnalysisPage';
import StepUploadFiles from '@/components/wizard/steps/StepUploadFiles';
import StepLaunch from '@/components/wizard/steps/StepLaunch';
import { buildLaunchParams } from '@/components/new-analysis/launchParams';
import {
  DEFAULT_DESEQ2_PARAMS,
  DEFAULT_ENRICHMENT,
} from '@/components/new-analysis/methodDefaults';
import api from '@/utils/api';
import { DatasetStatus, DatasetType, type Dataset, type Project } from '@/types';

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

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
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

/**
 * Laisse les requêtes en vol se poser (React Query notifie sur un `setTimeout`). L'assistant
 * appelle `refetch()` après un envoi : si la première lecture de la liste est encore en vol, il s'y
 * raccroche au lieu d'en relancer une — sans conséquence avec un vrai réseau, où l'envoi dure plus
 * longtemps que cette lecture, mais le faux serveur répond tout de suite.
 */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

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

  it('sends, for the same inputs, the parameters buildLaunchParams gives in the current wizard', async () => {
    renderPage('p1');
    await fillPage();

    // Réglages repliés : l'espèce et la méthode, changées comme dans l'assistant.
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
  it('sends the count table, the sample sheet and the built comparisons exactly as StepUploadFiles does', async () => {
    // L'assistant actuel, avec les mêmes fichiers.
    const wizard = render(
      withClient(
        <StepUploadFiles
          projectId="p1"
          matrixDatasetId={null}
          samplesDatasetId={null}
          contrastsDatasetId={null}
          conditionColumn={null}
          onComplete={jest.fn()}
        />
      )
    );
    const fileInputs = () => wizard.container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    await settle();
    fireEvent.change(fileInputs()[0], {
      target: { files: [new File(['gene_id\tS1\nG1\t10\n'], 'counts.tsv')] },
    });
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    await wizard.findByText('matrix-ds.tsv');
    fireEvent.change(fileInputs()[1], {
      target: { files: [new File(['sample_id\tcondition\nS1\tKO\n'], 'samples.tsv')] },
    });
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(2));
    await buildComparisons(wizard.container);
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(3));
    const expected = await uploadsSent();
    wizard.unmount();

    mockApi.post.mockClear();
    datasets = [];
    renderPage('p1');
    await fillPage();
    expect(await uploadsSent()).toEqual(expected);
    expect(expected.map((u) => u.fields.find(([key]) => key === 'dataset_type')?.[1])).toEqual([
      DatasetType.MATRIX,
      DatasetType.METADATA_SAMPLE,
      DatasetType.METADATA_CONTRAST,
    ]);
  });

  it('sends an uploaded contrast file as StepUploadFiles does', async () => {
    const contrast = 'comparison\tcondition1\tcondition2\nKO_vs_WT\tKO\tWT\n';
    const wizard = render(
      withClient(
        <StepUploadFiles
          projectId="p1"
          matrixDatasetId={null}
          samplesDatasetId={null}
          contrastsDatasetId={null}
          conditionColumn={null}
          onComplete={jest.fn()}
        />
      )
    );
    fireEvent.click(wizard.getByRole('button', { name: 'Upload a contrast file instead' }));
    const inputs = wizard.container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    fireEvent.change(inputs[inputs.length - 1], {
      target: { files: [new File([contrast], 'contrasts.tsv')] },
    });
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    const expected = await uploadsSent();
    wizard.unmount();

    mockApi.post.mockClear();
    datasets = [];
    renderPage('p1');
    chooseFile(block('Your counts'), 'counts.tsv');
    await waitFor(() => expect(block('Samples and groups')).toBeEnabled());
    chooseFile(block('Samples and groups'), 'samples.tsv');
    await waitFor(() => expect(block('Comparisons')).toBeEnabled());
    mockApi.post.mockClear();
    fireEvent.click(
      within(block('Comparisons')).getByRole('button', { name: 'Upload a contrast file instead' })
    );
    chooseFile(block('Comparisons'), 'contrasts.tsv', contrast);
    await waitFor(() => expect(postsTo('/datasets/upload')).toHaveLength(1));
    expect(await uploadsSent()).toEqual(expected);
  });
});

// ── R92 : le lancement ───────────────────────────────────────────────────────

describe('NewAnalysisPage — the launch (R92)', () => {
  it('sends exactly the request StepLaunch sends, then opens the study', async () => {
    const wizard = render(
      withClient(
        <StepLaunch
          projectId="p1"
          analysisName="KO vs WT"
          dataType="transcriptomics"
          matrixDatasetId="matrix-ds"
          samplesDatasetId="samples-ds"
          contrastsDatasetId="contrast-ds"
          conditionColumn="condition"
          deseq2Params={buildLaunchParams(DEFAULT_DESEQ2_PARAMS, DEFAULT_ENRICHMENT, 'human')}
          analysisId={null}
          onLaunched={jest.fn()}
          onComplete={jest.fn()}
          onBack={jest.fn()}
        />
      )
    );
    fireEvent.click(wizard.getByRole('button', { name: /launch analysis/i }));
    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    const [, expected] = postsTo('/analyses')[0];
    wizard.unmount();

    mockApi.post.mockClear();
    renderPage('p1');
    await fillPage('KO vs WT');
    fireEvent.click(screen.getByRole('button', { name: 'Start the analysis' }));

    await waitFor(() => expect(postsTo('/analyses')).toHaveLength(1));
    expect(postsTo('/analyses')[0][1]).toEqual(expected);
    expect(expected).toMatchObject({ data_type: 'transcriptomics', project_id: 'p1' });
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
