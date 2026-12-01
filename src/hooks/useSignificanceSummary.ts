'use client';

/**
 * The one DEG count for the comparison screen.
 *
 * Before this hook the page carried two counts that disagreed — 1,185 up in the header against
 * 1,195 up in the overview, both captioned with the same thresholds:
 *
 * - the header read `dataset_metadata.comparisons[…].deg_up`, frozen at ingestion by
 *   `_compute_stats_with_padj_col`. When the Parquet has a `contrast:<comparison>` column that
 *   function counts the upstream pipeline's UP/DOWN labels and **never applies padj or log2FC**
 *   at all; otherwise it applies `min_log2fc`, whose default is 1.0 rather than 0.58. Either way
 *   the number was blind to the threshold control.
 * - the overview recounted the volcano cloud at the live thresholds.
 *
 * The gap was the genes the upstream pipeline had not labelled but which pass the UI's own rule.
 * Everything on the screen now derives from this hook, so there is a single definition:
 * recomputed from the cloud at the thresholds the user is actually looking at.
 *
 * Costs nothing extra to call more than once — `useVolcanoPoints` is keyed without thresholds
 * (`['visualization','volcano-cloud', …]`), so every caller shares one React Query entry and a
 * threshold change recounts in memory without a request.
 *
 * **At the analysis's own thresholds.** Given them (`own`, from `analysisThresholdsOf`), the count
 * follows `countingRule`: at the default page thresholds it is the R pipeline's `contrast:` UP/DOWN
 * labels (`padj < fdr`, `|log2FC| >= min_log2fc`), not a recount at 0.05 / 0.58 that let in the
 * genes between 0.58 and log2(1.5) the pipeline had not labelled; tightened page thresholds narrow
 * it. Without them (an imported table), the page thresholds, as before.
 */

import { useMemo } from 'react';
import { useThresholds } from '@/contexts/ComparisonSelectionContext';
import { useVolcanoPoints } from '@/hooks/useVisualizations';
import {
  deriveSignificance,
  type AnalysisThresholds,
  type SignificanceSummary,
} from '@/utils/volcano';

export interface SignificanceSummaryResult {
  /** Up / down / not-significant at the live thresholds. `null` until the cloud has loaded. */
  summary: SignificanceSummary | null;
  isLoading: boolean;
  isError: boolean;
}

export function useSignificanceSummary(
  datasetId: string,
  comparisonName: string,
  enabled: boolean = true,
  own: AnalysisThresholds | null = null
): SignificanceSummaryResult {
  const thresholds = useThresholds();
  const { data, isLoading, isError } = useVolcanoPoints(datasetId, comparisonName, enabled);

  const points = data?.points;
  // By value: a caller that rebuilds the same thresholds each render does not recount.
  const ownPadj = own?.padj;
  const ownLogfc = own?.logfc;

  const summary = useMemo(
    () =>
      points
        ? deriveSignificance(
            points,
            thresholds,
            ownPadj === undefined || ownLogfc === undefined
              ? null
              : { padj: ownPadj, logfc: ownLogfc }
          )
        : null,
    [points, thresholds, ownPadj, ownLogfc]
  );

  return { summary, isLoading, isError };
}
