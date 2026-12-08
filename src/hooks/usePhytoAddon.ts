/**
 * React Query hooks for the Phyto & positioning add-on of a comparison (CosmOmics add-on).
 *
 * The backend owns every number: these hooks fetch, start a recomputation, poll it, and
 * record the two decisions (organisms, review flag). Nothing is computed here.
 */
import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/utils/api';
import type {
  PhytoActiveCard,
  PhytoAddonState,
  PhytoClaimsMap,
  PhytoComputeRequest,
  PhytoProximity,
  PhytoResultSummary,
} from '@/types/phyto';

export function phytoBasePath(datasetId: string, comparisonName: string) {
  return `/datasets/${datasetId}/comparisons/${encodeURIComponent(comparisonName)}/phyto-addon`;
}

export function phytoAddonKey(datasetId: string | undefined, comparisonName: string | undefined) {
  return ['phyto-addon', datasetId, comparisonName] as const;
}

/**
 * The URLs the API returns are relative to the axios base (which ends with `/api/v1`). A URL
 * that repeats the prefix is tolerated so it is not doubled.
 */
export function phytoApiPath(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return path.replace(/^\/api\/v1(?=\/)/, '');
}

export function isComputing(result: PhytoResultSummary | null | undefined): boolean {
  return !!result && (result.status === 'pending' || result.status === 'running');
}

/** HTTP status of an axios error, if any. */
export function httpStatusOf(err: unknown): number | undefined {
  const status = (err as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status === 'number' ? status : undefined;
}

/** State of the add-on for a comparison. Only fetched when `enabled` (add-on unlocked). */
export function usePhytoAddon(datasetId: string | undefined, comparisonName: string | undefined, enabled: boolean) {
  return useQuery<PhytoAddonState>({
    queryKey: phytoAddonKey(datasetId, comparisonName),
    queryFn: async () => {
      const res = await api.get<PhytoAddonState>(phytoBasePath(datasetId as string, comparisonName as string));
      return res.data;
    },
    enabled: enabled && !!datasetId && !!comparisonName,
    staleTime: 1000 * 30,
    // 403 (no add-on) and 503 (referential not installed) are answers, not glitches.
    retry: false,
  });
}

/**
 * Live status of the result being computed. Polls `current.status_url` every 2 s while it
 * is pending or running; once it is done or failed, the add-on state is fetched again so
 * `shown` carries the new result. Returns the freshest summary known.
 */
export function usePhytoResultStatus(
  datasetId: string | undefined,
  comparisonName: string | undefined,
  current: PhytoResultSummary | null | undefined,
) {
  const queryClient = useQueryClient();
  const active = isComputing(current);
  const statusUrl = current?.status_url;
  const query = useQuery<PhytoResultSummary>({
    queryKey: ['phyto-addon-status', statusUrl],
    queryFn: async () => {
      const res = await api.get<PhytoResultSummary>(phytoApiPath(statusUrl as string));
      return res.data;
    },
    enabled: active && !!statusUrl,
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status === undefined || status === 'pending' || status === 'running' ? 2000 : false;
    },
    retry: 2,
  });

  // One refetch of the add-on state per status update that ends the computation.
  const handled = useRef<string | null>(null);
  const finished = query.data && (query.data.status === 'done' || query.data.status === 'failed');
  useEffect(() => {
    if (!active || !finished) return;
    const stamp = `${statusUrl}|${query.dataUpdatedAt}`;
    if (handled.current === stamp) return;
    handled.current = stamp;
    queryClient.invalidateQueries({ queryKey: phytoAddonKey(datasetId, comparisonName) });
  }, [active, finished, statusUrl, query.dataUpdatedAt, queryClient, datasetId, comparisonName]);

  if (!active) return current ?? null;
  return query.data && query.data.id === current?.id ? query.data : (current ?? null);
}

function useStateMutation<TVars>(
  datasetId: string | undefined,
  comparisonName: string | undefined,
  send: (base: string, vars: TVars) => Promise<{ data: PhytoAddonState }>,
) {
  const queryClient = useQueryClient();
  return useMutation<PhytoAddonState, unknown, TVars>({
    mutationFn: async (vars) => {
      const res = await send(phytoBasePath(datasetId as string, comparisonName as string), vars);
      return res.data;
    },
    // Every write answers with the same shape as the GET: it becomes the state.
    onSuccess: (state) => {
      queryClient.setQueryData(phytoAddonKey(datasetId, comparisonName), state);
    },
  });
}

/** Recompute for new organisms or claims. 200 when cached (done), 202 when the worker runs it. */
export function useComputePhyto(datasetId: string | undefined, comparisonName: string | undefined) {
  return useStateMutation<PhytoComputeRequest>(datasetId, comparisonName, (base, body) =>
    api.post<PhytoAddonState>(base, body),
  );
}

/**
 * A comparison without a delivery sets itself up from its own DE table: the first time its
 * state says it can, the computation is started once, with the default parameters. Returns the
 * mutation, for its error.
 */
export function useAutoStartPhyto(
  datasetId: string | undefined,
  comparisonName: string | undefined,
  state: PhytoAddonState | undefined,
) {
  const start = useStateMutation<void>(datasetId, comparisonName, (base) =>
    api.post<PhytoAddonState>(base, {}),
  );
  const started = useRef<string | null>(null);
  const canStart = !!state && !state.configured && !!state.can_start;
  const key = `${datasetId}|${comparisonName}`;
  const { mutate } = start;
  useEffect(() => {
    if (!canStart || started.current === key) return;
    started.current = key;
    mutate();
  }, [canStart, key, mutate]);
  return start;
}

/** Mark the organisms as validated (deciders only). */
export function useValidatePhytoOrganisms(datasetId: string | undefined, comparisonName: string | undefined) {
  return useStateMutation<void>(datasetId, comparisonName, (base) =>
    api.post<PhytoAddonState>(`${base}/organisms/validate`),
  );
}

/** Record the decision on the review flag (deciders only). */
export function useRecordPhytoReviewDecision(datasetId: string | undefined, comparisonName: string | undefined) {
  return useStateMutation<string>(datasetId, comparisonName, (base, decision) =>
    api.put<PhytoAddonState>(`${base}/review-decision`, { decision }),
  );
}

/** Points of Figure A (proximity map) of the result shown. A result never changes: cached for good. */
export function usePhytoProximity(url: string | undefined) {
  return useQuery<PhytoProximity>({
    queryKey: ['phyto-addon-proximity', url],
    queryFn: async () => (await api.get<PhytoProximity>(phytoApiPath(url as string))).data,
    enabled: !!url,
    staleTime: Infinity,
    retry: 1,
  });
}

/** Points of Figure B (claims map) of the result shown. */
export function usePhytoClaimsMap(url: string | undefined) {
  return useQuery<PhytoClaimsMap>({
    queryKey: ['phyto-addon-claims-map', url],
    queryFn: async () => (await api.get<PhytoClaimsMap>(phytoApiPath(url as string))).data,
    enabled: !!url,
    staleTime: Infinity,
    retry: 1,
  });
}

/** Card of one reference of a result (`resultUrl` = the result's `status_url`), once asked for. */
export function usePhytoActive(resultUrl: string | undefined, reference: string | null) {
  return useQuery<PhytoActiveCard>({
    queryKey: ['phyto-addon-active', resultUrl, reference],
    queryFn: async () =>
      (
        await api.get<PhytoActiveCard>(`${phytoApiPath(resultUrl as string)}/actives`, {
          params: { reference },
        })
      ).data,
    enabled: !!resultUrl && !!reference,
    staleTime: Infinity,
    retry: 1,
  });
}

/** A blob as a `data:` URL: no object URL to release, and the CSP allows `data:` images. */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * A 2D structure the API serves (the session is a header, so the image is fetched through the
 * client), as a `data:` URL the card can show. A few kilobytes, cached for the session.
 */
export function useStructureImage(url: string | undefined) {
  const query = useQuery<string>({
    queryKey: ['phyto-addon-structure', url],
    queryFn: async () => {
      const res = await api.get(phytoApiPath(url as string), { responseType: 'blob' });
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: 'image/png' });
      return blobToDataUrl(blob);
    },
    enabled: !!url,
    staleTime: Infinity,
    retry: false,
  });
  return { src: query.data ?? null, isLoading: query.isLoading, isError: query.isError };
}

/**
 * Save one of the files the API lists for the result shown (a CSV table or an SVG figure).
 * Fetched through the client because the session is a header, not a cookie.
 */
export async function downloadPhytoFile(url: string, filename: string): Promise<void> {
  const res = await api.get(phytoApiPath(url), { responseType: 'blob' });
  const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
  const href = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(href);
}
