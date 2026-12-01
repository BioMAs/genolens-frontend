/**
 * What the DEG heatmap of a comparison draws. On an analysis with a VST, what SciLicium's
 * `plot_deg_heatmap.R` draws: the VST, the samples of the two compared conditions, the top 50
 * DEGs at the analysis' own thresholds, clustered together. Anything else, what it always drew.
 */
import {
  analysisThresholds,
  degHeatmapPlan,
  DEFAULT_HEATMAP_THRESHOLDS,
  MATRIX_SELECTION,
  vstHeatmapSamples,
} from '@/components/heatmap/degHeatmapPlan';
import type { ComparisonSamples } from '@/hooks/useComparisonSamples';
import {
  DatasetStatus,
  DatasetType,
  type ContrastMeta,
  type Dataset,
  type SelfServiceAnalysis,
} from '@/types';

function dataset(id: string, type: DatasetType, partial: Partial<Dataset> = {}): Dataset {
  return {
    id,
    project_id: 'p1',
    name: id,
    type,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    ...partial,
  };
}

const MATRIX = dataset('counts', DatasetType.MATRIX);
const VST = dataset('vst-1', DatasetType.MATRIX, {
  dataset_metadata: { source: 'vst', analysis_id: 'a1' },
});
const DEG = dataset('deg-1', DatasetType.DEG, {
  dataset_metadata: { analysis_id: 'a1', comparison_name: 'KO_vs_WT', min_log2fc: 0.58 },
});

function analysis(overrides: Partial<SelfServiceAnalysis> = {}): SelfServiceAnalysis {
  return {
    id: 'a1',
    params: { fdr: 0.01, min_log2fc: 1.5 },
    intermediate_dataset_ids: { vst: 'vst-1' },
    ...overrides,
  } as unknown as SelfServiceAnalysis;
}

const CONTRAST: ContrastMeta = {
  kind: 'pairwise',
  test: { genotype: 'KO' },
  reference: { genotype: 'WT' },
  label: 'KO vs WT',
  test_label: 'KO',
  reference_label: 'WT',
  test_samples: ['s1', 's2'],
  reference_samples: ['s5', 's6'],
  n_test: 2,
  n_ref: 2,
};

/** What `useComparisonSamples` read off the sheet: another set, to tell the two apart. */
const SHEET_SAMPLES: ComparisonSamples = {
  sampleIds: ['s1', 's2', 's3'],
  conditionMap: { s1: 'KO', s2: 'KO', s3: 'WT' },
  conditions: { left: 'KO', right: 'WT' },
};
const NO_SAMPLES: ComparisonSamples = { sampleIds: [], conditionMap: {}, conditions: null };

describe('analysisThresholds', () => {
  it("reads the analysis' FDR and the DEG dataset's log2FC threshold", () => {
    expect(analysisThresholds(analysis(), DEG)).toEqual({ padj: 0.01, logfc: 0.58 });
  });

  it("falls back to the analysis' log2FC when the DEG dataset records none", () => {
    const deg = dataset('deg-2', DatasetType.DEG, { dataset_metadata: {} });
    expect(analysisThresholds(analysis(), deg)).toEqual({ padj: 0.01, logfc: 1.5 });
  });

  it('keeps a log2FC threshold of 0, which is a real choice', () => {
    const deg = dataset('deg-2', DatasetType.DEG, { dataset_metadata: { min_log2fc: 0 } });
    expect(analysisThresholds(analysis(), deg).logfc).toBe(0);
  });

  it('falls back to 0.05 and 1, one threshold at a time, for what is absent or out of range', () => {
    const deg = dataset('deg-2', DatasetType.DEG, { dataset_metadata: { min_log2fc: 'high' } });
    expect(analysisThresholds(undefined, deg)).toEqual(DEFAULT_HEATMAP_THRESHOLDS);
    expect(analysisThresholds(analysis({ params: { fdr: 2 } } as never), DEG)).toEqual({
      padj: 0.05,
      logfc: 0.58,
    });
    expect(analysisThresholds(analysis({ params: { fdr: 0 } } as never), DEG).padj).toBe(0.05);
  });
});

describe('vstHeatmapSamples', () => {
  it("takes the contrast's samples, test then reference, under its side labels", () => {
    expect(vstHeatmapSamples(CONTRAST, SHEET_SAMPLES)).toEqual({
      sampleIds: ['s1', 's2', 's5', 's6'],
      sampleConditionMap: { s1: 'KO', s2: 'KO', s5: 'WT', s6: 'WT' },
    });
  });

  it('reads the sheet when the run recorded no contrast', () => {
    expect(vstHeatmapSamples(null, SHEET_SAMPLES)).toEqual({
      sampleIds: ['s1', 's2', 's3'],
      sampleConditionMap: { s1: 'KO', s2: 'KO', s3: 'WT' },
    });
  });

  it('reads the sheet when the contrast lists no sample', () => {
    const empty = { ...CONTRAST, test_samples: [], reference_samples: [] };
    expect(vstHeatmapSamples(empty, SHEET_SAMPLES).sampleIds).toEqual(['s1', 's2', 's3']);
  });

  it('leaves the samples out rather than passing empty ones', () => {
    expect(vstHeatmapSamples(undefined, NO_SAMPLES)).toEqual({
      sampleIds: undefined,
      sampleConditionMap: undefined,
    });
  });
});

describe('degHeatmapPlan', () => {
  const input = {
    degDataset: DEG,
    analysis: analysis(),
    datasets: [MATRIX, VST, DEG],
    contrast: CONTRAST,
    samples: SHEET_SAMPLES,
    fallbackMatrix: MATRIX,
  };

  it("draws the top 50 DEGs of an analysis with a ready VST on that VST, clustered together", () => {
    expect(degHeatmapPlan(input)).toEqual({
      matrix: VST,
      selection: {
        source: 'vst',
        thresholds: { padj: 0.01, logfc: 0.58 },
        topN: 50,
        clusterTogether: true,
      },
      sampleIds: ['s1', 's2', 's5', 's6'],
      sampleConditionMap: { s1: 'KO', s2: 'KO', s5: 'WT', s6: 'WT' },
    });
  });

  it('finds the VST by its metadata when the analysis names none', () => {
    const plan = degHeatmapPlan({ ...input, analysis: analysis({ intermediate_dataset_ids: {} }) });
    expect(plan?.matrix).toBe(VST);
  });

  it('keeps the old heatmap while the VST is not ready', () => {
    const processing = { ...VST, status: DatasetStatus.PROCESSING };
    const plan = degHeatmapPlan({ ...input, datasets: [MATRIX, processing, DEG] });
    expect(plan).toEqual({
      matrix: MATRIX,
      selection: MATRIX_SELECTION,
      sampleIds: SHEET_SAMPLES.sampleIds,
      sampleConditionMap: SHEET_SAMPLES.conditionMap,
    });
  });

  it('keeps the old heatmap for a DEG table no analysis produced, on the samples read', () => {
    const plan = degHeatmapPlan({ ...input, analysis: undefined, contrast: null });
    expect(plan?.matrix).toBe(MATRIX);
    expect(plan?.selection).toBe(MATRIX_SELECTION);
    // The very arrays, not copies: they are dependencies of the heatmap request.
    expect(plan?.sampleIds).toBe(SHEET_SAMPLES.sampleIds);
    expect(plan?.sampleConditionMap).toBe(SHEET_SAMPLES.conditionMap);
  });

  it('keeps the old heatmap for an analysis that left no VST', () => {
    const plan = degHeatmapPlan({
      ...input,
      analysis: analysis({ id: 'a9', intermediate_dataset_ids: {} }),
    });
    expect(plan?.matrix).toBe(MATRIX);
    expect(plan?.selection).toBe(MATRIX_SELECTION);
  });

  it('is null with neither a VST nor a matrix', () => {
    expect(degHeatmapPlan({ ...input, analysis: undefined, fallbackMatrix: undefined })).toBeNull();
  });
});
