'use client';

/**
 * Everything a comparison screen needs to know about its data, resolved once.
 *
 * Extracted from `ComparisonDetail`, which held all of this in hand-rolled effects and then
 * prop-drilled it. Four of those states were already available as React Query hooks or could
 * be, so they are now: `project` and `datasets` are drop-ins, and the samples and the matrix
 * gene map moved to hooks of their own. Pulling `datasets` from `useProjectDatasets` also
 * **deduplicates a fetch** that happened twice per page, since the comparison sidebar nav (since
 * removed) already called it.
 *
 * The resolution chain below is moved **verbatim**. It is not obvious code and it is not
 * supposed to be improved here: the scoping to `analysisId` records a real bug fix (comparisons
 * from other analyses sharing a name used to bleed in), and every `find` prefers a READY
 * dataset so that a failed or superseded duplicate is never picked. Changing the *source* of
 * `datasets` is the whole point of this extraction; changing the rules is not.
 *
 * Deliberately still in `ComparisonDetail`: the DEG statistics, whose effect also `api.patch`es
 * dataset metadata back — a write on read that has to become an explicit mutation before it
 * moves anywhere — and the reprocess poll loop.
 */

import { useMemo } from 'react';
import {
  Dataset,
  DatasetStatus,
  DatasetType,
  Project,
  type ContrastMeta,
  type SelfServiceAnalysis,
} from '@/types';
import { analysisIdOfDataset } from '@/components/study/analysisLabels';
import { useAnalysis } from '@/hooks/useAnalyses';
import { useProject, useProjectDatasets } from '@/hooks/useProjectData';
import { useComparisonSamples, type ComparisonSamples } from '@/hooks/useComparisonSamples';
import { useMatrixGeneMap, type MatrixGeneMap } from '@/hooks/useMatrixGeneMap';
import { contrastOf } from '@/lib/contrastMeta';

/** The analysis is gone: asking again would not bring it back. */
const isNotFound = (error: unknown): boolean =>
  (error as { response?: { status?: number } } | null)?.response?.status === 404;

export interface ComparisonContext {
  project: Project | undefined;
  datasets: Dataset[];
  /** The comparison name as the URL spells it, decoded. */
  decodedName: string;
  /**
   * The stored comparison key, which can differ from the URL when the URL carries a dataset
   * display name ("DEG Analysis — KO vs WT") rather than the key ("KO_vs_WT").
   */
  actualComparisonName: string;
  degDataset: Dataset | undefined;
  /**
   * The contrast the DEG dataset records (`contrastOf`), or `null` for an old analysis. Resolved
   * here once, and stable between renders: the samples below are read from it, and the reading
   * page prints it ("expo against ctrl, at T6").
   */
  contrast: ContrastMeta | null;
  /**
   * The analysis the DEG dataset comes from, once its record is read: `undefined` while it is on
   * its way, when the dataset names none, and when it cannot be read. Its `params.design_spec`
   * gives the order the factors of a multi-factor contrast are read in.
   */
  analysis: SelfServiceAnalysis | undefined;
  /**
   * The DEG dataset names an analysis whose record is still on its way: what is read from it (its
   * VST, its thresholds) is not known yet, rather than missing.
   */
  analysisPending: boolean;
  enrichmentDataset: Dataset | undefined;
  matrixDataset: Dataset | undefined;
  samples: ComparisonSamples;
  geneMap: MatrixGeneMap;
  isLoading: boolean;
  isError: boolean;
}

interface Params {
  projectId: string;
  comparisonName: string;
  analysisId?: string;
  /** `?datasetId=` — pins the DEG dataset explicitly, bypassing the name matching. */
  globalDatasetId?: string | null;
}

/**
 * Scope candidate datasets to the current analysis (when known) so comparisons
 * from OTHER analyses sharing the same name don't bleed in ("mélange entre
 * analyses"). Falls back to the full project list if the analysis has none.
 *
 * Moved out of the hook verbatim so the study table scopes a row exactly as the reading it links
 * to (`/analyses/{aid}/comparisons/{name}`) will.
 */
export function scopeToAnalysis(datasets: Dataset[], analysisId: string | undefined): Dataset[] {
  if (!datasets || datasets.length === 0) return [];
  if (analysisId) {
    const inAnalysis = datasets.filter((d) => d.dataset_metadata?.analysis_id === analysisId);
    if (inAnalysis.length > 0) return inAnalysis;
  }
  return datasets;
}

/**
 * The enrichment dataset of a comparison, among `datasets` (already scoped by the caller).
 *
 * Moved out of the hook verbatim so the study table can name a comparison's leading process
 * from the very file its reading will open — one rule, not two that drift. A dataset named after
 * the comparison wins over one that merely lists it in `enrichment_comparisons`; a READY one wins
 * over a failed or superseded duplicate.
 */
export function findEnrichmentDataset(
  datasets: Dataset[],
  decodedName: string,
  actualComparisonName: string
): Dataset | undefined {
  if (datasets.length === 0) return undefined;

  const byName = datasets.filter(
    (d) =>
      d.type === DatasetType.ENRICHMENT &&
      (d.dataset_metadata?.comparison_name === actualComparisonName ||
        d.dataset_metadata?.comparison_name === decodedName ||
        d.name === decodedName)
  );

  // Also match enrichment files via enrichment_comparisons metadata
  const byComparisons = datasets.filter(
    (d) =>
      d.type === DatasetType.ENRICHMENT &&
      Array.isArray(d.dataset_metadata?.enrichment_comparisons) &&
      ((d.dataset_metadata.enrichment_comparisons as unknown[]).includes(actualComparisonName) ||
        (d.dataset_metadata.enrichment_comparisons as unknown[]).includes(decodedName))
  );

  const matches = byName.length > 0 ? byName : byComparisons;
  // Prefer a READY dataset so failed/old duplicates are never picked.
  return matches.find((d) => d.status === DatasetStatus.READY) ?? matches[0];
}

export function useComparisonContext({
  projectId,
  comparisonName,
  analysisId,
  globalDatasetId,
}: Params): ComparisonContext {
  const projectQuery = useProject(projectId);
  const datasetsQuery = useProjectDatasets(projectId);
  // Memoised, not `?? []` inline: a fresh empty array each render would re-run the whole
  // resolution chain below, and a new `degDataset` identity would ripple into every consumer.
  const datasets = useMemo(() => datasetsQuery.data ?? [], [datasetsQuery.data]);

  const decodedName = useMemo(() => decodeURIComponent(comparisonName), [comparisonName]);

  const scopedDatasets = useMemo(
    () => scopeToAnalysis(datasets, analysisId),
    [datasets, analysisId]
  );

  const degDataset = useMemo(() => {
    if (globalDatasetId) {
      return datasets.find((d) => d.id === globalDatasetId);
    }
    if (scopedDatasets.length === 0) return undefined;
    const matches = scopedDatasets.filter(
      (d) =>
        d.type === DatasetType.DEG &&
        (d.dataset_metadata?.comparison_name === decodedName ||
          d.name === decodedName ||
          (Array.isArray(d.dataset_metadata?.comparisons) &&
            (d.dataset_metadata.comparisons as unknown[]).includes(decodedName)) ||
          (d.dataset_metadata?.comparisons &&
            typeof d.dataset_metadata.comparisons === 'object' &&
            !Array.isArray(d.dataset_metadata.comparisons) &&
            decodedName in (d.dataset_metadata.comparisons as object)))
    );
    // Prefer a READY dataset so failed/old duplicates are never picked.
    return matches.find((d) => d.status === DatasetStatus.READY) ?? matches[0];
  }, [scopedDatasets, datasets, globalDatasetId, decodedName]);

  const actualComparisonName = useMemo(() => {
    if (!degDataset) return decodedName;
    const meta = degDataset.dataset_metadata;
    if (meta?.comparison_name) return meta.comparison_name;
    if (Array.isArray(meta?.comparisons) && meta.comparisons.length > 0) return meta.comparisons[0];
    return decodedName;
  }, [degDataset, decodedName]);

  const enrichmentDataset = useMemo(
    () => findEnrichmentDataset(scopedDatasets, decodedName, actualComparisonName),
    [scopedDatasets, decodedName, actualComparisonName]
  );

  const matrixDataset = useMemo(() => {
    if (!datasets || datasets.length === 0) return undefined;
    return datasets.find((d) => d.type === DatasetType.MATRIX && d.status === DatasetStatus.READY);
  }, [datasets]);

  // The contrast the analysis ran, when it wrote one (every new analysis does): it names the
  // comparison's samples and sides, which a multi-factor name cannot. Memoised on the dataset,
  // since `contrastOf` builds a new object and the samples below depend on its identity.
  const contrast = useMemo(() => contrastOf(degDataset), [degDataset]);
  // The conditions of an analysis' samples are read in the sheet of THAT analysis, by its column
  // (or, in a multi-factor one, from the cells of its VST): the study's first sheet and a column
  // called `condition` are only what a dataset that names no analysis, or an analysis that cannot
  // be read, leaves. While the record is on its way nothing is read, not even the wrong sheet: so
  // an analysis that was deleted (404) is not retried, or it would hold the samples back for the
  // retry delay. Any other failure (a 5xx, the network) gets one more try: the study's first sheet
  // may group the samples another way, and a hiccup is no reason to read it.
  const degAnalysisId = analysisIdOfDataset(degDataset);
  const analysisQuery = useAnalysis(degAnalysisId ?? '', !!degAnalysisId, {
    retry: (failureCount, error) => !isNotFound(error) && failureCount < 1,
  });
  const analysisPending = !!degAnalysisId && analysisQuery.isPending;
  const samplesQuery = useComparisonSamples(datasets, comparisonName, contrast, {
    analysis: analysisQuery.data,
    pending: analysisPending,
  });
  const geneMapQuery = useMatrixGeneMap(matrixDataset);

  return {
    project: projectQuery.data,
    datasets,
    decodedName,
    actualComparisonName,
    degDataset,
    contrast,
    analysis: analysisQuery.data,
    analysisPending,
    enrichmentDataset,
    matrixDataset,
    samples: samplesQuery.data,
    geneMap: geneMapQuery.data ?? { genes: [], nameByGene: {} },
    // Only the project and its datasets gate the screen. The samples and the gene map feed
    // individual panels, which show their own loading state — blocking the whole comparison on
    // them would be a regression from the effects this replaces, which never did.
    isLoading: projectQuery.isLoading || datasetsQuery.isLoading,
    isError: projectQuery.isError || datasetsQuery.isError,
  };
}
