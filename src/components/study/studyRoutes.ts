/**
 * Les adresses que la page d'étude écrit : la lecture d'une comparaison, et Comparer.
 *
 * Sans React, pour que le contrat d'URL se teste seul.
 */

import { readingHref } from '@/components/reading/readingRoutes';

/**
 * La lecture d'une comparaison de l'étude, épinglée à son jeu DEG (`?datasetId=`).
 *
 * Le nom seul ne suffit pas : deux analyses d'une même étude peuvent porter une comparaison du
 * même nom (« Re-run with new parameters »), et la lecture prendrait alors le premier jeu qui le
 * porte. `useComparisonContext` honore `?datasetId=` avant toute recherche par nom.
 *
 * Quand le jeu DEG appartient à une analyse (`analysisId`, sa métadonnée `analysis_id`), le lien
 * passe par elle : `/analyses/{aid}/comparisons/{nom}`. La lecture y cherche alors son
 * enrichissement dans cette analyse seule, et non dans toute l'étude — la règle de
 * `scopeToAnalysis`, que la table applique aussi à son processus en tête.
 */
export function studyComparisonHref(
  projectId: string,
  comparison: { name: string; dataset_id: string },
  analysisId?: string
): string {
  const reading = analysisId
    ? `/projects/${projectId}/analyses/${encodeURIComponent(analysisId)}/comparisons/${encodeURIComponent(comparison.name)}`
    : readingHref(projectId, comparison.name);
  return `${reading}?datasetId=${encodeURIComponent(comparison.dataset_id)}`;
}

/** Une comparaison cochée : son nom, et le jeu DEG qui la porte. */
export interface ComparePick {
  name: string;
  datasetId: string;
}

/**
 * Comparer, avec les comparaisons cochées dans l'ordre où elles l'ont été : un `c=<nom>` suivi de
 * son `ds=<jeu>`, chaque valeur encodée par `encodeURIComponent` (une espace devient `%20`, jamais
 * `+`), pour que la page les relise telles quelles.
 *
 * Le jeu accompagne le nom : deux analyses d'une même étude peuvent porter une comparaison du même
 * nom, et sans lui Comparer prendrait la première pour les deux. Une adresse qui ne porte que des
 * `c=` (un lien d'avant) se lit encore, par le nom seul — voir `readCompareQuery`.
 */
export function compareHref(projectId: string, picks: readonly ComparePick[]): string {
  const query = picks
    .map(({ name, datasetId }) => `c=${encodeURIComponent(name)}&ds=${encodeURIComponent(datasetId)}`)
    .join('&');
  return `/projects/${projectId}/compare${query ? `?${query}` : ''}`;
}

/** Les paramètres d'une page, tels que Next les donne : décodés, une clé répétée en tableau. */
export type SearchParamsRecord = Record<string, string | string[] | undefined>;

const listOf = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/**
 * Ce qu'une adresse de Comparer demande : les noms des `?c=` répétés, dans l'ordre, et le jeu de
 * chacun quand l'adresse en porte.
 *
 * Les `ds=` s'apparient aux `c=` par leur rang. Qu'il en manque un, ou qu'il y en ait un de trop,
 * et l'appariement n'a plus de sens : un jeu décalé d'un cran épinglerait une comparaison au jeu
 * d'une autre. On ne garde alors aucun jeu, et les noms se résolvent seuls. Un nom vide est
 * écarté avec son jeu.
 */
export function readCompareQuery(query: SearchParamsRecord): {
  names: string[];
  datasetIds: string[];
} {
  const rawNames = listOf(query.c);
  const rawDatasets = listOf(query.ds);
  const paired = rawDatasets.length === rawNames.length;
  const names: string[] = [];
  const datasetIds: string[] = [];
  rawNames.forEach((name, index) => {
    if (name === '') return;
    names.push(name);
    if (paired) datasetIds.push(rawDatasets[index]);
  });
  return { names, datasetIds };
}
