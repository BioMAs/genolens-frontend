/**
 * L'état d'une étude sur l'accueil, d'après deux sources : ses statistiques (`dashboard-stats`) et ses
 * analyses en file ou en cours.
 *
 * Les statistiques ne comptent que les jeux au statut `PROCESSING`. Une analyse GenoLens, elle, ne crée
 * aucun jeu tant qu'elle tourne (ses jeux naissent `PENDING` quand le calcul s'achève) : une étude dont
 * l'analyse est en file ou en cours se lirait donc « prête », avec zéro comparaison, pendant tout le
 * calcul. Les analyses comblent ce trou ; et sans comparaison, une étude ne se lit jamais « Ready ».
 *
 * Pur et sans React : la règle est le contrat, chaque branche se teste sans rendu.
 */

import { SelfServiceAnalysisStatus } from '@/types';
import type { ProjectDashboardStats } from '@/types/project-stats';

export type StudyState =
  | { kind: 'computing' }
  | { kind: 'failed' }
  | { kind: 'none' }
  | { kind: 'ready'; failed: number };

/** Une analyse qui attend (en file) ou tourne : celle qui fait « calculer » l'étude. */
export const isActiveAnalysis = (status: SelfServiceAnalysisStatus): boolean =>
  status === SelfServiceAnalysisStatus.PENDING || status === SelfServiceAnalysisStatus.RUNNING;

/**
 * Dans l'ordre :
 *  1. `computing` : une analyse en file ou en cours (`activeAnalyses`), ou un jeu en cours dans les
 *     statistiques. Il l'emporte : le reste n'est pas fini, et une relance sur une étude qui a déjà
 *     des résultats calcule quand même ;
 *  2. `undefined` tant que les statistiques manquent : rien n'est affiché plutôt qu'un « Ready » supposé ;
 *  3. `failed` : des jeux en échec et aucune comparaison ;
 *  4. `none` : aucune comparaison, et rien en échec (aucun jeu, ou des jeux seulement en attente) ;
 *  5. `ready`, avec le nombre de jeux en échec qu'une étude qui a des résultats peut aussi porter.
 *
 * « Résultats » veut dire au moins une comparaison : un jeu de matrice prêt n'est pas un résultat.
 */
export function studyState(
  stats: ProjectDashboardStats | undefined,
  activeAnalyses: number
): StudyState | undefined {
  if (activeAnalyses > 0 || (stats && stats.datasets_processing > 0)) return { kind: 'computing' };
  if (!stats) return undefined;
  if (stats.total_comparisons === 0) {
    return stats.datasets_failed > 0 ? { kind: 'failed' } : { kind: 'none' };
  }
  return { kind: 'ready', failed: stats.datasets_failed };
}
