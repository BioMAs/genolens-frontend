'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import api from '@/utils/api';
import { Dataset } from '@/types';

type Row = Record<string, unknown>;

export interface SampleConditionOptions {
  /**
   * `params.condition_column` of the analysis: the sheet column its comparisons were built on,
   * matched without regard to case. Not in the sheet, or absent: the mapped `condition` column,
   * then `condition`.
   */
  conditionColumn?: string | null;
  /**
   * `sample_cells` of the VST dataset of a multi-factor analysis: the cell of each sample. Used as
   * is, in place of any column, and the sheet is not read.
   */
  sampleCells?: Record<string, string> | null;
}

/** The column that names the sample of a row: the mapped one, with the usual fallbacks. */
export function sampleColumnOf(mapping: Record<string, string>): string {
  return mapping.sample_id || mapping.sample || 'sample_id';
}

export function sampleOf(row: Row, sampleColumn: string): unknown {
  return row[sampleColumn] ?? row.sample ?? row['ini.sample.name'];
}

/**
 * The column that holds the condition, read off the first row of the sheet. The analysis' own
 * column wins, when the sheet has one by that name; then the mapped `condition`, then `condition`.
 *
 * `own` tells whether it is the analysis' column: a blank there is a sample the analysis did not
 * place, which another column must not decide.
 */
export function conditionColumnOf(
  firstRow: Row | undefined,
  mapping: Record<string, string>,
  conditionColumn?: string | null
): { column: string; own: boolean } {
  if (conditionColumn && firstRow) {
    const wanted = conditionColumn.toLowerCase();
    const found = Object.keys(firstRow).find((key) => key.toLowerCase() === wanted);
    if (found !== undefined) return { column: found, own: true };
  }
  return { column: mapping.condition || 'condition', own: false };
}

/** The condition of a row, in the column `conditionColumnOf` chose. */
export function conditionOfRow(row: Row, chosen: { column: string; own: boolean }): unknown {
  return chosen.own ? row[chosen.column] : (row[chosen.column] ?? row.condition);
}

/** `sample -> condition` for every sample of the sheet that has both. */
export function buildSampleConditionMap(
  rows: Row[],
  mapping: Record<string, string>,
  conditionColumn?: string | null
): Record<string, string> {
  const sampleColumn = sampleColumnOf(mapping);
  const chosen = conditionColumnOf(rows[0], mapping, conditionColumn);

  const map: Record<string, string> = {};
  for (const row of rows) {
    const sample = sampleOf(row, sampleColumn);
    const condition = conditionOfRow(row, chosen);
    if (sample != null && condition != null) map[String(sample)] = String(condition);
  }
  return map;
}

/**
 * Build a {sample -> condition} map for ALL samples of a sample-metadata dataset
 * (unfiltered — every condition in the analysis). Column names are resolved from the analysis'
 * condition column, then the dataset's column_mapping, with the usual fallbacks.
 *
 * With `sampleCells` (a multi-factor analysis) that map is returned as is and nothing is queried.
 */
export function useSampleConditionMap(
  samplesDataset?: Dataset,
  options: SampleConditionOptions = {}
): UseQueryResult<Record<string, string>> {
  const { conditionColumn = null, sampleCells = null } = options;
  const datasetId = samplesDataset?.id;
  const query = useQuery({
    // One answer per column: two analyses can read the same sheet by two different columns.
    queryKey: ['sample-condition-map', datasetId, conditionColumn],
    enabled: !!datasetId && !sampleCells,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const resp = await api.post(`/datasets/${datasetId}/query`, { limit: 5000 });
      const rows: Row[] = Array.isArray(resp.data?.data) ? resp.data.data : [];
      return buildSampleConditionMap(rows, samplesDataset?.column_mapping ?? {}, conditionColumn);
    },
  });

  if (sampleCells) {
    // Already known, so a settled result: no pending state to wait out, no fetch to wait for.
    return {
      ...query,
      data: sampleCells,
      status: 'success',
      isSuccess: true,
      isPending: false,
      isLoading: false,
      isError: false,
      error: null,
    } as UseQueryResult<Record<string, string>>;
  }
  return query;
}
