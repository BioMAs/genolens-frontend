/**
 * Un refus d'importation GEO se lit, quelle que soit la forme de son `detail` : `/datasets/
 * import-from-geo` passe par la garde de licence, dont le 403 porte un objet (`{ error, message }`),
 * et un 422 de FastAPI porte une liste de `msg`. Rendus tels quels, ils faisaient tomber la page
 * (« Objects are not valid as a React child »).
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GeoImportPanel from '@/components/new-analysis/GeoImportPanel';
import api from '@/utils/api';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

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

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.get.mockResolvedValue({ data: GEO_SEARCH });
});

async function importRefusedWith(refusal: unknown) {
  mockApi.post.mockRejectedValue(refusal);
  const onImported = jest.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GeoImportPanel projectId="p1" onImported={onImported} />
    </QueryClientProvider>
  );
  fireEvent.change(screen.getByPlaceholderText(/breast cancer RNA-seq/), { target: { value: 'liver' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('button', { name: /Import$/ }));
  await waitFor(() => expect(mockApi.post).toHaveBeenCalledWith('/datasets/import-from-geo', {
    project_id: 'p1',
    accession: 'GSE100',
    organism: 'human',
  }));
  return onImported;
}

describe('GeoImportPanel — import refusals of any shape (R100)', () => {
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
          data: { detail: [{ msg: 'Field required' }, { msg: 'Input should be a valid string' }] },
        },
      },
      'Field required; Input should be a valid string',
    ],
    [
      'a string detail',
      { response: { status: 404, data: { detail: 'No count matrix for this series.' } } },
      'No count matrix for this series.',
    ],
    [
      'no usable detail',
      new Error('Network Error'),
      'Import of GSE100 failed. Please try another series.',
    ],
  ])('shows %s as text, without crashing', async (_label, refusal, text) => {
    const onImported = await importRefusedWith(refusal);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    // La liste reste là : on peut importer une autre série.
    expect(screen.getByRole('button', { name: /Import$/ })).toBeEnabled();
  });
});
