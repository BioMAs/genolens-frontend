/**
 * L'export des DEG parcourt le serveur page par page : `fetchAllDegGenes` ne doit pas s'arrêter à la
 * millième ligne, ni boucler si le compte dérive pendant la lecture. Les composants qui exportent
 * (`FocusDialog`) la simulent ; c'est ici que la boucle tourne pour de bon, avec `api` simulé.
 */
import { DEG_MAX_PAGE_SIZE, fetchAllDegGenes, toDegExportRow, type DegGeneRow } from '@/hooks/useDegGenes';
import api from '@/utils/api';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const mockedGet = api.get as jest.Mock;

const THRESHOLDS = { padj: 0.05, logfc: 0.58 };

const row = (over: Partial<DegGeneRow>): DegGeneRow => ({
  gene_id: 'ENSG00',
  gene_name: null,
  log_fc: 1,
  padj: 0.01,
  regulation: 'UP',
  pvalue: null,
  base_mean: null,
  ...over,
});

// Two pages, so a single-request export (the old thousand-row reach) would lose a gene.
const PAGES: Record<number, DegGeneRow[]> = {
  1: [
    row({ gene_id: 'ENSG01', gene_name: 'TP53', log_fc: 2.5, padj: 1e-8 }),
    row({ gene_id: 'ENSG02', gene_name: null, log_fc: -1.75, padj: 0.004, regulation: 'DOWN' }),
  ],
  2: [row({ gene_id: 'ENSG03', gene_name: 'MYC', log_fc: 1.2, padj: 0.03 })],
};

const pageParam = (call: unknown[]) => (call[1] as { params: { page: number } }).params.page;

beforeEach(() => mockedGet.mockReset());

describe('fetchAllDegGenes', () => {
  it('walks every page in order, at the given thresholds and the full page size', async () => {
    mockedGet.mockImplementation((_url: string, config: { params: { page: number } }) =>
      Promise.resolve({
        data: {
          genes: PAGES[config.params.page] ?? [],
          pagination: { page: config.params.page, page_size: 1000, total: 3, total_pages: 2 },
        },
      }),
    );

    const rows = await fetchAllDegGenes('ds-1', 'KO_vs_WT', THRESHOLDS);

    expect(rows.map((r) => r.gene_id)).toEqual(['ENSG01', 'ENSG02', 'ENSG03']);
    expect(mockedGet.mock.calls.map(pageParam)).toEqual([1, 2]);
    expect(mockedGet.mock.calls[0][0]).toBe('/datasets/ds-1/deg-genes/KO_vs_WT');
    expect(mockedGet.mock.calls[0][1]).toEqual({
      params: {
        page: 1,
        page_size: DEG_MAX_PAGE_SIZE,
        padj_max: 0.05,
        logfc_min: 0.58,
        sort_by: 'padj',
        sort_order: 'asc',
      },
    });
    expect(DEG_MAX_PAGE_SIZE).toBe(1000);
  });

  it('encodes a comparison name that holds a slash or a space', async () => {
    mockedGet.mockResolvedValue({ data: { genes: [], pagination: { total: 0, total_pages: 1 } } });

    await fetchAllDegGenes('ds-1', 'Cond A / Cond B', THRESHOLDS);

    expect(mockedGet.mock.calls[0][0]).toBe('/datasets/ds-1/deg-genes/Cond%20A%20%2F%20Cond%20B');
  });

  it('stops on an empty page even when the count says there is more', async () => {
    mockedGet.mockImplementation((_url: string, config: { params: { page: number } }) =>
      Promise.resolve({
        data: {
          genes: config.params.page === 1 ? PAGES[1] : [],
          pagination: { total: 5000, total_pages: 5 },
        },
      }),
    );

    const rows = await fetchAllDegGenes('ds-1', 'KO_vs_WT', THRESHOLDS);

    expect(rows).toHaveLength(2);
    expect(mockedGet.mock.calls.map(pageParam)).toEqual([1, 2]);
  });

  it('falls back to the total when the server sends no page count', async () => {
    mockedGet.mockImplementation((_url: string, config: { params: { page: number } }) =>
      Promise.resolve({
        data: {
          genes: PAGES[config.params.page] ?? [],
          pagination: { total: DEG_MAX_PAGE_SIZE + 1 },
        },
      }),
    );

    const rows = await fetchAllDegGenes('ds-1', 'KO_vs_WT', THRESHOLDS);

    expect(rows).toHaveLength(3);
    expect(mockedGet.mock.calls.map(pageParam)).toEqual([1, 2]);
  });

  it('returns one page when that page is the last', async () => {
    mockedGet.mockResolvedValue({
      data: { genes: PAGES[1], pagination: { total: 2, total_pages: 1 } },
    });

    const rows = await fetchAllDegGenes('ds-1', 'KO_vs_WT', THRESHOLDS);

    expect(rows).toHaveLength(2);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });
});

describe('toDegExportRow', () => {
  it('names the columns a reader expects and keeps numbers as numbers', () => {
    expect(toDegExportRow(PAGES[1][0])).toEqual({
      gene_id: 'ENSG01',
      gene_symbol: 'TP53',
      log2_fold_change: 2.5,
      adjusted_p_value: 1e-8,
      regulation: 'UP',
    });
  });

  it('writes an empty symbol for a gene without a name', () => {
    expect(toDegExportRow(PAGES[1][1]).gene_symbol).toBe('');
  });
});
