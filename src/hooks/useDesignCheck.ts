'use client';

/**
 * The server's reading of a multi-factor design: levels, cells, formula, residual df, problems.
 *
 * `POST /analyses/design-check` is a pure function of its body, so it is a `useQuery` keyed on
 * that body: the same spec asks nothing twice, and the builder can call it with no factor at all
 * just to learn the levels of each column.
 *
 * Three things the builder relies on:
 * - the spec is debounced (400 ms), so typing a contrast name or ticking a level does not post
 *   per keystroke. The IDs are not: a new dataset asks at once;
 * - `check` is the answer to the spec on screen, or `undefined`. While the debounce runs or the
 *   request is in flight, the query still holds the previous spec's answer (`keepPreviousData`,
 *   so there is no flash of an empty panel) but the hook does not hand it out: showing it would
 *   let a stale "ok" enable the launch button for a design nobody checked;
 * - a failure is a sentence (`refusalText`), with no automatic retry: a 404 or a 422 does not get
 *   better on a second try, and the builder should say so now, not after three. `refetch` is the
 *   user's own retry ("Try again" after a network error).
 *
 * `error` takes precedence over `check`: when `error` is set, `check` is `undefined`, and a reader
 * shows the error and keeps the launch blocked.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { refusalText } from '@/components/new-analysis/refusalText';
import api from '@/utils/api';
import type { DesignCheck, DesignSpec } from '@/types';

const DEBOUNCE_MS = 400;

export interface UseDesignCheckInput {
  projectId: string;
  matrixDatasetId: string | null;
  samplesDatasetId: string | null;
  spec: DesignSpec;
}

export interface UseDesignCheckResult {
  /**
   * The check of the current spec, `undefined` until it has come back (never a previous one's),
   * and `undefined` whenever `error` is set.
   */
  check: DesignCheck | undefined;
  /** A check is due or in flight for the current spec. */
  isChecking: boolean;
  /** Why the current spec could not be checked. Wins over `check`. */
  error: string | null;
  /** Asks again for the current spec (a no-op until both datasets are set and the spec settled). */
  refetch: () => void;
}

/** `value` once it has stopped changing for `delay` ms; the first value goes through at once. */
function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    if (value === debounced) return;
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, debounced, delay]);
  return debounced;
}

export function useDesignCheck({
  projectId,
  matrixDatasetId,
  samplesDatasetId,
  spec,
}: UseDesignCheckInput): UseDesignCheckResult {
  // Debounced as a string: the callers build a new spec object on every render, and an object in
  // the dependencies would restart the timer each time.
  const specJson = JSON.stringify(spec);
  const settledJson = useDebounced(specJson, DEBOUNCE_MS);
  const settled = settledJson === specJson;
  const hasDatasets = Boolean(matrixDatasetId) && Boolean(samplesDatasetId);
  // Not while the spec is still being edited: a change of datasets and of spec in the same render
  // must not post the old spec to the new datasets.
  const enabled = hasDatasets && settled;

  const query = useQuery({
    queryKey: ['design-check', projectId, matrixDatasetId, samplesDatasetId, settledJson],
    queryFn: async () =>
      (
        await api.post<DesignCheck>('/analyses/design-check', {
          project_id: projectId,
          matrix_dataset_id: matrixDatasetId,
          samples_dataset_id: samplesDatasetId,
          design_spec: JSON.parse(settledJson) as DesignSpec,
        })
      ).data,
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { refetch: refetchQuery } = query;
  const refetch = useCallback(() => {
    if (enabled) void refetchQuery();
  }, [enabled, refetchQuery]);

  // `isPlaceholderData`: the data on the query belongs to an earlier key.
  const current = enabled && !query.isPlaceholderData;
  const error =
    current && query.error
      ? refusalText(query.error, 'Could not check the design. Please try again.')
      : null;
  return {
    check: current && !error ? query.data : undefined,
    isChecking: hasDatasets && (!settled || query.isFetching),
    error,
    refetch,
  };
}
