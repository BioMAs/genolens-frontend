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
 * même nom, et la lecture prendrait alors le premier jeu qui le porte. `useComparisonContext`
 * honore `?datasetId=` avant toute recherche par nom.
 */
export function studyComparisonHref(
  projectId: string,
  comparison: { name: string; dataset_id: string }
): string {
  return `${readingHref(projectId, comparison.name)}?datasetId=${encodeURIComponent(comparison.dataset_id)}`;
}

/**
 * Comparer, avec les comparaisons cochées dans l'ordre où elles l'ont été : un `?c=` par nom,
 * encodé par `encodeURIComponent` (une espace devient `%20`, jamais `+`), pour que la page les
 * relise tels quels.
 */
export function compareHref(projectId: string, names: readonly string[]): string {
  const query = names.map((name) => `c=${encodeURIComponent(name)}`).join('&');
  return `/projects/${projectId}/compare${query ? `?${query}` : ''}`;
}
