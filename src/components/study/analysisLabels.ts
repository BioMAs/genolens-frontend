/**
 * À quelle analyse appartient un jeu DEG, et comment la dire.
 *
 * Le pipeline nomme chaque jeu DEG d'après sa comparaison : deux analyses d'une même étude qui
 * portent la comparaison `KO_vs_WT` donnent deux jeux de ce même nom. Seule l'analyse les
 * distingue, et elle se lit dans les métadonnées du jeu (`analysis_id`). La table de l'étude et
 * Comparer le disent par son nom.
 *
 * Supprimer une analyse n'enlève que son enregistrement : ses jeux et ses comparaisons restent
 * dans l'étude, avec un `analysis_id` qui ne désigne plus personne. On les dit « deleted
 * analysis » — mais seulement quand la liste des analyses est connue : tant qu'elle n'est pas
 * arrivée (ou si elle ne vient pas), rien ne prouve qu'une analyse a disparu, et on ne le dit pas.
 *
 * Sans React, pour que la règle se teste seule.
 */

import type { Dataset, SelfServiceAnalysis } from '@/types';

/** Ce qu'on écrit pour un jeu dont l'analyse n'existe plus. */
export const DELETED_ANALYSIS_LABEL = 'deleted analysis';

/** L'analyse que nomme un jeu dans ses métadonnées (`analysis_id`), s'il en nomme une. */
export function analysisIdOfDataset(dataset: Dataset | undefined): string | undefined {
  const analysisId = dataset?.dataset_metadata?.analysis_id;
  return typeof analysisId === 'string' && analysisId !== '' ? analysisId : undefined;
}

/**
 * Le nom à montrer pour une analyse : le sien, ou « deleted analysis » quand la liste des analyses
 * est connue et ne la contient pas. `undefined` quand il n'y a rien à dire : le jeu n'a pas
 * d'analyse (un fichier versé à part), ou la liste n'est pas connue (`analyses` absent).
 */
export function analysisLabel(
  analysisId: string | undefined,
  analyses: readonly SelfServiceAnalysis[] | undefined
): string | undefined {
  if (analysisId === undefined || analyses === undefined) return undefined;
  return analyses.find((a) => a.id === analysisId)?.name ?? DELETED_ANALYSIS_LABEL;
}

/**
 * Les jeux dont l'analyse a été supprimée : ils en nomment une (`analysis_id`) qui n'est plus dans
 * la liste des analyses. Jamais avant que cette liste soit connue (`analyses` absent) : rien n'est
 * alors dit supprimé.
 */
export function isFromDeletedAnalysis(
  dataset: Dataset,
  analyses: readonly SelfServiceAnalysis[] | undefined
): boolean {
  const analysisId = analysisIdOfDataset(dataset);
  return (
    analyses !== undefined &&
    analysisId !== undefined &&
    !analyses.some((a) => a.id === analysisId)
  );
}
