/**
 * Le nuage de contrastes dessine ce que la page Comparer lui donne : deux comparaisons et les
 * seuils de l'étude. Il n'a plus ni sélecteurs ni seuils propres — ils se règlent ailleurs (les
 * sélecteurs dans la page, les seuils dans la lecture d'une comparaison, une fois par étude).
 *
 * recharts est remplacé : dans jsdom `ResponsiveContainer` n'a aucune taille et ne dessinerait
 * rien. Les séries deviennent des étiquettes, pour lire les noms et les comptes de la légende.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ContrastScatter from '@/components/ContrastScatter';
import type { ComparisonRef } from '@/components/MultiComparisonVenn';
import { ThemeProvider } from '@/contexts/ThemeContext';
import api from '@/utils/api';
import { DEFAULT_THRESHOLDS, type VolcanoThresholds } from '@/utils/volcano';
import scatterJson from '../fixtures/contrastScatter.json';
import type { ContrastScatterResult } from '@/hooks/useContrastScatter';

/**
 * Une réponse de `POST /datasets/{id}/logfc-scatter` : trois gènes dans le même sens (deux up, un
 * down), un en sens inverse, deux propres à la première comparaison, un à la seconde, un non
 * significatif.
 */
const contrastScatterResult = () => JSON.parse(JSON.stringify(scatterJson)) as unknown as ContrastScatterResult;

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

jest.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ScatterChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Scatter: ({ name }: { name: string }) => <span data-testid="series">{name}</span>,
  XAxis: () => null,
  YAxis: () => null,
  ZAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ReferenceLine: () => null,
  Legend: () => null,
}));

const FIRST: ComparisonRef = {
  key: 'deg-1::KO_vs_WT',
  datasetId: 'deg-1',
  comparisonName: 'KO_vs_WT',
  label: 'KO_vs_WT',
  degCount: 120,
};
const SECOND: ComparisonRef = {
  key: 'deg-2::HET_vs_WT',
  datasetId: 'deg-2',
  comparisonName: 'HET_vs_WT',
  label: 'HET_vs_WT',
  degCount: 80,
};

function renderScatter(thresholds: VolcanoThresholds = DEFAULT_THRESHOLDS) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (t: VolcanoThresholds) => (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ContrastScatter first={FIRST} second={SECOND} thresholds={t} />
      </ThemeProvider>
    </QueryClientProvider>
  );
  const view = render(tree(thresholds));
  return { ...view, rerenderWith: (t: VolcanoThresholds) => view.rerender(tree(t)) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.post.mockResolvedValue({ data: contrastScatterResult() });
});

describe('ContrastScatter', () => {
  it('requests the two comparisons at the study thresholds, as soon as it is shown', async () => {
    renderScatter({ padj: 0.01, logfc: 1 });

    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(1));
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/deg-1/logfc-scatter', {
      comparison_refs: [
        { dataset_id: 'deg-1', comparison_name: 'KO_vs_WT', label: 'KO_vs_WT' },
        { dataset_id: 'deg-2', comparison_name: 'HET_vs_WT', label: 'HET_vs_WT' },
      ],
      padj_threshold: 0.01,
      logfc_threshold: 1,
    });
  });

  it('has no threshold input, no selector and no run button of its own', async () => {
    renderScatter();
    await screen.findByRole('heading', { name: 'log2FC scatter' });

    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compare contrasts/ })).not.toBeInTheDocument();
  });

  it('asks again when the study thresholds change', async () => {
    const { rerenderWith } = renderScatter({ padj: 0.05, logfc: 0.58 });
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(1));

    rerenderWith({ padj: 0.001, logfc: 2 });

    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(2));
    expect(mockApi.post.mock.calls[1][1]).toMatchObject({ padj_threshold: 0.001, logfc_threshold: 2 });
  });

  it('names the groups the way the page does, with their counts', async () => {
    renderScatter();

    await screen.findByRole('heading', { name: 'log2FC scatter' });
    expect(screen.getAllByTestId('series').map((el) => el.textContent)).toEqual([
      'Same direction (3)',
      'Opposite directions (1)',
      'Only in the first (2)',
      'Only in the second (1)',
      'Not significant (1)',
    ]);
  });

  it('shows the correlation and what one comparison has that the other did not test', async () => {
    renderScatter();

    expect(await screen.findByText('0.512')).toBeInTheDocument();
    expect(screen.getByText('Pearson r (n=8)')).toBeInTheDocument();
    expect(screen.getByText(/Not tested in the second/)).toHaveTextContent('4');
    expect(screen.getByText(/Not tested in the first/)).toHaveTextContent('5');
  });

  // R87 : « Only in the first » est un seul compte sur la page — le groupe `specific_a` des cinq
  // chiffres, de la légende et du tableau. Les gènes que l'autre comparaison n'a pas testés (4 et 5
  // ici) sont un autre compte : ils ne reprennent pas ce nom.
  it('names a single count "Only in the first", the one of the legend, not the genes the other did not test', async () => {
    renderScatter();
    await screen.findByRole('heading', { name: 'log2FC scatter' });

    const footnote = screen.getByText(/Shared genes/).parentElement as HTMLElement;
    expect(footnote.textContent).not.toMatch(/Only in the/);
    expect(footnote).toHaveTextContent('Shared genes: 8');

    // Le terme garde son compte de groupe (2 et 1 : `specific_a` et `specific_b`) dans la légende.
    expect(screen.getByText('Only in the first (2)')).toBeInTheDocument();
    expect(screen.getByText('Only in the second (1)')).toBeInTheDocument();
    expect(screen.queryByText(/Only in the first \(4\)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Only in the second \(5\)/)).not.toBeInTheDocument();
  });

  it('says what a downsampled plot keeps in the words of the legend', async () => {
    const result = contrastScatterResult();
    // Assez de gènes non significatifs pour dépasser le plafond du tracé.
    for (let i = 0; i < 6000; i += 1) {
      result.points.push({
        gene: `NS${i}`,
        gene_id: `ns-${i}`,
        logfc_a: 0.1,
        logfc_b: -0.1,
        padj_a: 0.9,
        padj_b: 0.9,
        quadrant: 'ns',
      });
    }
    mockApi.post.mockResolvedValue({ data: result });
    renderScatter();

    const note = await screen.findByText(/Plot downsampled/);
    expect(note).toHaveTextContent(/every gene in opposite directions or only in one comparison/);
    expect(note.textContent).not.toMatch(/discordant|specific/);
    expect(note).toHaveTextContent(/CSV export contains every gene/);
  });

  it('says what the server said when the request fails', async () => {
    mockApi.post.mockRejectedValue({ response: { data: { detail: 'No DEG data for: KO_vs_WT' } } });
    renderScatter();

    expect(await screen.findByText('No DEG data for: KO_vs_WT')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'log2FC scatter' })).not.toBeInTheDocument();
  });
});
