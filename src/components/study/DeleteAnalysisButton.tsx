'use client';

/**
 * « Delete analysis » : supprimer une analyse de l'étude.
 *
 * Le geste de la carte d'analyse (`AnalysisStatusCard`, que le lot 7 supprime avec l'onglet
 * Analyses), sorti ici : même mutation (`useDeleteAnalysis`, `DELETE /analyses/{id}`, puis la
 * liste des analyses redemandée), même confirmation (`Delete analysis "<nom>"?`), même attente
 * (« Deleting… ») et même message d'échec.
 *
 * **Le droit.** La carte montrait le bouton à tout le monde et laissait le serveur refuser
 * (403). Ici le bouton n'apparaît qu'à ceux que le serveur accepte (`delete_analysis`) : celui qui
 * a lancé l'analyse, ou le propriétaire de l'étude. Un simple membre la lit sans pouvoir l'ôter.
 *
 * Seulement sur une analyse terminée (prête ou en échec), comme la carte : une analyse en file ou
 * en cours s'annule (« Cancel »), elle ne se supprime pas — l'effacer en cours toucherait au quota
 * du mois. Aux appelants de ne la poser que là.
 */

import { useCallback } from 'react';
import { useDeleteAnalysis } from '@/hooks/useAnalyses';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProjectSummary } from '@/hooks/useProjectData';
import type { SelfServiceAnalysis } from '@/types';

/** Qui peut supprimer une analyse : la règle de `DELETE /analyses/{id}`. */
export function useCanDeleteAnalysis(projectId: string) {
  const { data: summary } = useProjectSummary(projectId);
  const { user } = useCurrentUser();
  const ownerId = summary?.project?.owner_id;
  const userId = user?.id;
  return useCallback(
    (analysis: SelfServiceAnalysis) =>
      !!userId && (analysis.user_id === userId || ownerId === userId),
    [userId, ownerId]
  );
}

export default function DeleteAnalysisButton({
  analysis,
  projectId,
}: {
  analysis: SelfServiceAnalysis;
  projectId: string;
}) {
  const canDelete = useCanDeleteAnalysis(projectId);
  const deleteAnalysis = useDeleteAnalysis(projectId);
  if (!canDelete(analysis)) return null;

  const handleDelete = () => {
    if (!window.confirm(`Delete analysis "${analysis.name}"?`)) return;
    deleteAnalysis.mutate(analysis.id);
  };
  const label = deleteAnalysis.isPending ? 'Deleting…' : 'Delete analysis';

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleDelete}
        disabled={deleteAnalysis.isPending}
        // Le nom visible d'abord, puis l'analyse : on entend laquelle on supprime.
        aria-label={`${label}, ${analysis.name}`}
        className="text-caption text-muted hover:text-danger-ink-hover disabled:opacity-50"
      >
        {label}
      </button>
      {deleteAnalysis.isError && (
        <span role="alert" className="text-caption text-danger-ink">
          Could not delete the analysis. Please try again.
        </span>
      )}
    </span>
  );
}
