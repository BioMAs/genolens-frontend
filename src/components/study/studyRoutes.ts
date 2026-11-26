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

/**
 * Comparer, avec les comparaisons cochées dans l'ordre où elles l'ont été : un `?c=` par nom,
 * encodé par `encodeURIComponent` (une espace devient `%20`, jamais `+`), pour que la page les
 * relise tels quels.
 */
export function compareHref(projectId: string, names: readonly string[]): string {
  const query = names.map((name) => `c=${encodeURIComponent(name)}`).join('&');
  return `/projects/${projectId}/compare${query ? `?${query}` : ''}`;
}
