/**
 * The genes the DEG heatmap sends to `/cluster-heatmap`, and how it asks for them.
 *
 * The pipeline's way (`plot_deg_heatmap.R`): the 50 smallest adjusted p-values at the analysis'
 * thresholds, whatever their direction, in a single clustering. The old way, kept for the
 * matrix fallback: UP and DOWN clustered apart.
 */
import { renderHook, waitFor } from '@testing-library/react';
import api from '@/utils/api';
import { pickHeatmapGenes, useHeatmapData, type HeatmapGeneRow } from '@/components/heatmap/useHeatmapData';
import type { ClusteringParams } from '@/components/heatmap/types';
import { DatasetStatus, DatasetType, type Dataset } from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

const row = (gene_id: string, logFC: number, padj: number): HeatmapGeneRow => ({ gene_id, logFC, padj });

const ROWS = [row('UP1', 2, 1e-3), row('DN1', -3, 1e-9), row('UP2', 1.5, 1e-6), row('DN2', -1, 1e-2)];

describe('pickHeatmapGenes', () => {
  it('ranks every gene by adjusted p-value into one list, to be clustered together', () => {
    expect(pickHeatmapGenes(ROWS, { topN: 3, clusterTogether: true })).toEqual({
      up: ['DN1', 'UP2', 'UP1'],
      down: [],
    });
  });

  it('keeps the order of genes tied on padj', () => {
    const tied = [row('B', 1, 0.01), row('A', -1, 0.01), row('C', 1, 0.001)];
    expect(pickHeatmapGenes(tied, { topN: 0, clusterTogether: true }).up).toEqual(['C', 'B', 'A']);
  });

  it('splits UP and DOWN, half of the top each, when they are clustered apart', () => {
    expect(pickHeatmapGenes(ROWS, { topN: 2, clusterTogether: false })).toEqual({
      up: ['UP1'],
      down: ['DN1'],
    });
  });

  it('draws every DEG for a top of 0, however lopsided UP and DOWN are', () => {
    const lopsided = [row('U1', 1, 0.01), row('U2', 2, 0.01), row('U3', 3, 0.01), row('D1', -1, 0.01)];
    expect(pickHeatmapGenes(lopsided, { topN: 0, clusterTogether: false })).toEqual({
      up: ['U1', 'U2', 'U3'],
      down: ['D1'],
    });
  });
});

const dataset = (id: string, type: DatasetType): Dataset => ({
  id,
  project_id: 'p1',
  name: id,
  type,
  status: DatasetStatus.READY,
  created_at: '2026-11-20T00:00:00Z',
  updated_at: '2026-11-20T00:00:00Z',
});

const PARAMS: ClusteringParams = {
  top_n_genes: 50,
  method: 'ward',
  metric: 'euclidean',
  cluster_rows: true,
  cluster_cols: true,
};

// Hoisted: the hook refetches when one of these changes identity, and renderHook re-renders.
const DEG = dataset('deg-1', DatasetType.DEG);
const VST = dataset('vst-1', DatasetType.MATRIX);
const COUNTS = dataset('counts', DatasetType.MATRIX);
const SAMPLES = ['s1', 's2'];
const THRESHOLDS = { padj: 0.01, logfc: 0.58 };
const ALL_GENES: ClusteringParams = { ...PARAMS, top_n_genes: 0 };

describe('useHeatmapData — the VST heatmap', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.get.mockResolvedValue({
      data: {
        genes: [
          { gene_id: 'DN1', log_fc: -3, padj: 1e-9 },
          { gene_id: 'UP2', log_fc: 1.5, padj: 1e-6 },
          { gene_id: 'UP1', log_fc: 2, padj: 1e-3 },
        ],
      },
    });
    mockApi.post.mockResolvedValue({
      data: {
        x: ['s2', 's1'],
        up: { z: [[1, -1], [-1, 1], [0.5, -0.5]], y: ['UP2', 'DN1', 'UP1'] },
        down: { z: [], y: [] },
      },
    });
  });

  it("asks for the top 50 at the analysis' thresholds, and clusters them in one call", async () => {
    const { result } = renderHook(() =>
      useHeatmapData({
        degDataset: DEG,
        matrixDataset: VST,
        sampleIds: SAMPLES,
        comparisonName: 'KO_vs_WT',
        params: PARAMS,
        thresholds: THRESHOLDS,
        clusterTogether: true,
      })
    );

    await waitFor(() => expect(result.current.plotData).not.toBeNull());
    expect(mockApi.get).toHaveBeenCalledWith('/datasets/deg-1/deg-genes/KO_vs_WT', {
      params: expect.objectContaining({
        padj_max: 0.01,
        logfc_min: 0.58,
        sort_by: 'padj',
        sort_order: 'asc',
        page_size: 50,
      }),
    });
    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect(mockApi.post).toHaveBeenCalledWith(
      '/datasets/vst-1/cluster-heatmap',
      expect.objectContaining({
        up_gene_ids: ['DN1', 'UP2', 'UP1'],
        down_gene_ids: [],
        sample_ids: ['s1', 's2'],
        method: 'ward',
        metric: 'euclidean',
      })
    );
    expect(result.current.plotData).toEqual({
      z: [[1, -1], [-1, 1], [0.5, -0.5]],
      x: ['s2', 's1'],
      y: ['UP2', 'DN1', 'UP1'],
      logFCs: [1.5, -3, 2],
      type: 'clustering',
    });
    expect(result.current.isPreview).toBe(false);
  });

  it('keeps the fixed thresholds when none are given', async () => {
    const { result } = renderHook(() =>
      useHeatmapData({
        degDataset: DEG,
        matrixDataset: COUNTS,
        comparisonName: 'KO_vs_WT',
        params: ALL_GENES,
      })
    );

    await waitFor(() => expect(result.current.plotData).not.toBeNull());
    expect(mockApi.get).toHaveBeenCalledWith('/datasets/deg-1/deg-genes/KO_vs_WT', {
      params: expect.objectContaining({ padj_max: 0.05, logfc_min: 1.0, page_size: 5000 }),
    });
    expect(mockApi.post).toHaveBeenCalledWith(
      '/datasets/counts/cluster-heatmap',
      expect.objectContaining({ up_gene_ids: ['UP2', 'UP1'], down_gene_ids: ['DN1'] })
    );
  });
});
