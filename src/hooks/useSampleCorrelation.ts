'use client';

/**
 * The Spearman correlation between the samples of an analysis, over every gene of its VST.
 *
 * Computed here rather than read from `GET /datasets/{id}/sample-correlations`, which does not
 * fit: it only reads a cache that `POST /precompute-sample-clustering` fills, and that cache holds
 * Pearson on the 2,000 most variable genes, each z-scored — not Spearman on the VST. Filling it
 * would also leave a sample clustering of the VST that `/cluster-heatmap` then reuses, laying the
 * DEG heatmap of a comparison out over every sample of the analysis instead of its own.
 *
 * The price is the whole VST in one `/query`: genes × samples numbers. The caller asks for it
 * only on demand, and not above `MAX_CORRELATION_CELLS`.
 */

import { useQuery } from '@tanstack/react-query';
import api from '@/utils/api';
import { isQCReport } from '@/components/study/analysisQuality';
import { sampleCorrelationOf, type SampleCorrelation } from '@/lib/sampleCorrelation';
import type { Dataset, DatasetQueryResponse } from '@/types';

/** What `/query` serves at most in one call. */
const QUERY_ROW_LIMIT = 100_000;

/**
 * Above this many values (genes × samples) the VST is not brought into the browser: about 20,000
 * genes over 50 samples, tens of megabytes of JSON.
 */
export const MAX_CORRELATION_CELLS = 1_000_000;

/** The genes and samples of a VST, as its QC report counts them; `null` when it has none. */
export function vstShapeOf(vst: Dataset): { genes: number; samples: number } | null {
  const report = vst.dataset_metadata?.qc_report;
  if (!isQCReport(report)) return null;
  return { genes: report.genes_after_filter, samples: report.samples_passed };
}

export interface SampleCorrelationResult extends SampleCorrelation {
  /** The VST had more genes than one `/query` serves: the correlation covers the first ones. */
  truncated: boolean;
}

export function useSampleCorrelation(vst: Dataset | undefined, enabled: boolean) {
  return useQuery<SampleCorrelationResult>({
    queryKey: ['sample-correlation', vst?.id],
    enabled: enabled && !!vst,
    // A VST is written once by its analysis and never changes.
    staleTime: Infinity,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data } = await api.post<DatasetQueryResponse>(`/datasets/${vst!.id}/query`, {
        limit: QUERY_ROW_LIMIT,
      });
      const rows = Array.isArray(data?.data) ? data.data : [];
      return {
        ...sampleCorrelationOf(rows, data?.columns ?? []),
        truncated: (data?.total_rows ?? 0) > (data?.returned_rows ?? rows.length),
      };
    },
  });
}
