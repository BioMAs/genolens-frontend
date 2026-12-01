/**
 * What the DEG heatmap of a comparison draws: the matrix its values come from, the samples, the
 * genes and the thresholds that make a gene a DEG.
 *
 * An analysis that left a VST is drawn the way SciLicium's pipeline draws it
 * (`plot_deg_heatmap.R`): the VST of the analysis, only the samples of the two compared
 * conditions, the 50 DEGs with the smallest adjusted p-value at the analysis' own thresholds, row
 * z-scores, and one ward.D2 / euclidean clustering for all of those genes. Anything else (an
 * uploaded DEG table, an analysis with no VST) keeps the heatmap it always had: the study's first
 * ready matrix, every DEG at padj ≤ 0.05 and |log2FC| ≥ 1, UP and DOWN clustered apart.
 *
 * Pure, so the rules can be tested without a fetch.
 */

import { vstDatasetOf } from '@/components/study/analysisQuality';
import type { ComparisonSamples } from '@/hooks/useComparisonSamples';
import { DatasetStatus, type ContrastMeta, type Dataset, type SelfServiceAnalysis } from '@/types';

export interface HeatmapThresholds {
  /** A DEG has an adjusted p-value at or under this. */
  padj: number;
  /** And an absolute log2 fold change at or above this. */
  logfc: number;
}

/** The thresholds the heatmap always used, and still uses when no analysis gives its own. */
export const DEFAULT_HEATMAP_THRESHOLDS: HeatmapThresholds = { padj: 0.05, logfc: 1.0 };

/** As many DEGs as `plot_deg_heatmap.R` draws (`top_n = 50` in `visualization.smk`). */
export const VST_TOP_GENES = 50;

/** Which genes the heatmap draws, and how it clusters them. */
export interface HeatmapGeneSelection {
  /** Where the values come from: the analysis' VST, or the study's matrix. */
  source: 'vst' | 'matrix';
  thresholds: HeatmapThresholds;
  /** How many DEGs to draw, ranked by adjusted p-value; 0 draws them all. */
  topN: number;
  /** One clustering for every gene, as the pipeline does, or UP and DOWN clustered apart. */
  clusterTogether: boolean;
}

/** The heatmap as it was before the VST: every DEG at the fixed thresholds, UP and DOWN apart. */
export const MATRIX_SELECTION: HeatmapGeneSelection = {
  source: 'matrix',
  thresholds: DEFAULT_HEATMAP_THRESHOLDS,
  topN: 0,
  clusterTogether: false,
};

export interface DegHeatmapPlan {
  matrix: Dataset;
  selection: HeatmapGeneSelection;
  /** The samples to show; absent, the matrix's every sample is shown. */
  sampleIds?: string[];
  /** `sample -> condition`, for the annotation track; absent when no sample has one. */
  sampleConditionMap?: Record<string, string>;
}

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/**
 * The thresholds an analysis called its DEGs at: `params.fdr` of the analysis, and `min_log2fc`
 * of the DEG dataset (the worker copies it from the params), then of the params. A value that is
 * absent or out of range falls back to the default, one threshold at a time.
 */
export function analysisThresholds(
  analysis: SelfServiceAnalysis | undefined,
  degDataset: Dataset
): HeatmapThresholds {
  const fdr = finiteNumber(analysis?.params?.fdr);
  const logfc = [degDataset.dataset_metadata?.min_log2fc, analysis?.params?.min_log2fc]
    .map(finiteNumber)
    .find((value) => value !== undefined && value >= 0);
  return {
    padj: fdr !== undefined && fdr > 0 && fdr <= 1 ? fdr : DEFAULT_HEATMAP_THRESHOLDS.padj,
    logfc: logfc ?? DEFAULT_HEATMAP_THRESHOLDS.logfc,
  };
}

const nonEmptyList = (ids: string[]) => (ids.length > 0 ? ids : undefined);
const nonEmptyMap = (map: Record<string, string>) =>
  Object.keys(map).length > 0 ? map : undefined;

/**
 * The samples of the two compared conditions, on the VST.
 *
 * The contrast the run recorded comes first, as it is: its samples are the very columns of the
 * VST the same run wrote, so the sheet has nothing to vouch for (`useComparisonSamples` checks
 * them against the sheet, which is right for a matrix the analysis did not write). An older run
 * recorded none: the samples are those `useComparisonSamples` read off the analysis' sheet, by
 * its condition column.
 */
export function vstHeatmapSamples(
  contrast: ContrastMeta | null | undefined,
  samples: ComparisonSamples
): Pick<DegHeatmapPlan, 'sampleIds' | 'sampleConditionMap'> {
  const listed = contrast ? [...contrast.test_samples, ...contrast.reference_samples] : [];
  if (contrast && listed.length > 0) {
    const sampleConditionMap: Record<string, string> = {};
    for (const sample of contrast.test_samples) sampleConditionMap[sample] = contrast.test_label;
    for (const sample of contrast.reference_samples) {
      sampleConditionMap[sample] = contrast.reference_label;
    }
    return { sampleIds: listed, sampleConditionMap };
  }
  return {
    sampleIds: nonEmptyList(samples.sampleIds),
    sampleConditionMap: nonEmptyMap(samples.conditionMap),
  };
}

interface PlanInput {
  degDataset: Dataset;
  /** The analysis the DEG dataset comes from, once its record is read. */
  analysis: SelfServiceAnalysis | undefined;
  datasets: Dataset[];
  contrast: ContrastMeta | null | undefined;
  samples: ComparisonSamples;
  /** The matrix the heatmap read before the VST: the study's first ready matrix. */
  fallbackMatrix: Dataset | undefined;
}

/**
 * The heatmap of a comparison, or `null` when there is no matrix to draw it from.
 *
 * The VST counts only once it is ready: a VST still being ingested has no values to read, and
 * the matrix the heatmap always used is a better answer than an error.
 */
export function degHeatmapPlan({
  degDataset,
  analysis,
  datasets,
  contrast,
  samples,
  fallbackMatrix,
}: PlanInput): DegHeatmapPlan | null {
  const vst = analysis ? vstDatasetOf(analysis, datasets) : undefined;
  if (vst && vst.status === DatasetStatus.READY) {
    return {
      matrix: vst,
      selection: {
        source: 'vst',
        thresholds: analysisThresholds(analysis, degDataset),
        topN: VST_TOP_GENES,
        clusterTogether: true,
      },
      ...vstHeatmapSamples(contrast, samples),
    };
  }
  if (!fallbackMatrix) return null;
  return {
    matrix: fallbackMatrix,
    selection: MATRIX_SELECTION,
    sampleIds: nonEmptyList(samples.sampleIds),
    sampleConditionMap: nonEmptyMap(samples.conditionMap),
  };
}
