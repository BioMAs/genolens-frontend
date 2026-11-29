'use client';

/**
 * Les analyses en file ou en cours, par étude, telles que le cache les tient.
 *
 * Chaque ligne affichée de l'accueil charge les analyses de son étude (`useAnalyses`, quand elle
 * approche de l'écran) ; le tableau, la liste « Computing now » et la relance régulière ont besoin
 * de la somme. Plutôt que de faire remonter des états de lignes, on lit le cache : il est déjà le
 * magasin commun, et une étude dont les analyses ne sont pas chargées n'y figure simplement pas.
 *
 * L'instantané est une chaîne (stable tant que rien ne change), si bien que le composant ne se rend
 * à nouveau que lorsqu'une étude passe en cours ou cesse de l'être, et non à chaque événement du cache.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { SelfServiceAnalysisListResponse } from '@/types';
import { isActiveAnalysis } from './studyState';

/** `[[id, nombre]]`, trié, en JSON : une chaîne, donc comparable par `Object.is`. */
function snapshotOf(queryClient: QueryClient): string {
  const counts: Array<[string, number]> = [];
  for (const [key, data] of queryClient.getQueriesData<SelfServiceAnalysisListResponse>({
    queryKey: ['analyses'],
  })) {
    const projectId = key[1];
    if (typeof projectId !== 'string') continue;
    const active = data?.items?.filter((a) => isActiveAnalysis(a.status)).length ?? 0;
    if (active > 0) counts.push([projectId, active]);
  }
  return JSON.stringify(counts.sort(([a], [b]) => a.localeCompare(b)));
}

const NONE: ReadonlyMap<string, number> = new Map();

export function useActiveAnalyses(): ReadonlyMap<string, number> {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (notify: () => void) => queryClient.getQueryCache().subscribe(() => notify()),
    [queryClient]
  );
  const snapshot = useSyncExternalStore(subscribe, () => snapshotOf(queryClient), () => '[]');
  return useMemo(() => {
    const counts = JSON.parse(snapshot) as Array<[string, number]>;
    return counts.length === 0 ? NONE : new Map(counts);
  }, [snapshot]);
}
