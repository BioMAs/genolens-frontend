import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/utils/api';
import {
  SelfServiceAnalysis,
  SelfServiceAnalysisCreate,
  SelfServiceAnalysisListResponse,
  SelfServiceAnalysisStatus,
} from '@/types';

const POLL_INTERVAL = 5_000; // ms — poll every 5 s when job is active

const isActive = (status: SelfServiceAnalysisStatus) =>
  status === SelfServiceAnalysisStatus.PENDING ||
  status === SelfServiceAnalysisStatus.RUNNING;

/**
 * Vrai si une analyse active dans `before` ne l'est plus dans `after`.
 *
 * Le backend ne décompte une analyse qu'à la FIN du worker : le solde que lit
 * /users/me (cache 5 minutes) ne bouge donc pas au lancement, mais quand le
 * polling voit l'analyse quitter PENDING/RUNNING. Sans premier relevé connu
 * (`before` vide), rien n'est comparé : un simple affichage d'analyses déjà
 * terminées ne doit pas relire le profil.
 */
function anySettled(before: SelfServiceAnalysis[], after: SelfServiceAnalysis[]): boolean {
  const wasActive = new Set(before.filter((a) => isActive(a.status)).map((a) => a.id));
  return after.some((a) => wasActive.has(a.id) && !isActive(a.status));
}

// ---------------------------------------------------------------------------
// useAnalyses — list all analyses for a project (auto-polls when active)
// ---------------------------------------------------------------------------

export interface UseAnalysesOptions {
  /** Le client de l'application ne redemande rien à la montée ; l'accueil le demande ici. */
  refetchOnMount?: boolean;
  /** Le pas de relance tant qu'une analyse est en file ou en cours (défaut : 5 s). */
  pollMs?: number;
}

export function useAnalyses(projectId: string, enabled = true, options: UseAnalysesOptions = {}) {
  const qc = useQueryClient();
  return useQuery<SelfServiceAnalysisListResponse>({
    queryKey: ['analyses', projectId],
    queryFn: async () => {
      const previous = qc.getQueryData<SelfServiceAnalysisListResponse>(['analyses', projectId]);
      const res = await api.get<SelfServiceAnalysisListResponse>('/analyses', {
        params: { project_id: projectId },
      });
      if (anySettled(previous?.items ?? [], res.data.items)) {
        void qc.invalidateQueries({ queryKey: ['userProfile'] });
      }
      return res.data;
    },
    staleTime: 1_000 * 30, // 30 s
    gcTime: 1_000 * 60 * 5,
    enabled: !!projectId && enabled,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const hasActive = data.items.some((a) => isActive(a.status));
      return hasActive ? (options.pollMs ?? POLL_INTERVAL) : false;
    },
    ...(options.refetchOnMount !== undefined ? { refetchOnMount: options.refetchOnMount } : {}),
  });
}

// ---------------------------------------------------------------------------
// useAnalysis — single analysis (auto-polls when active)
// ---------------------------------------------------------------------------

export interface UseAnalysisOptions {
  /**
   * Défaut du client. `false` : un échec (analyse supprimée) se voit tout de suite, sans relance ;
   * une fonction décide selon l'erreur (relancer un 5xx, pas un 404).
   */
  retry?: boolean | number | ((failureCount: number, error: Error) => boolean);
}

export function useAnalysis(analysisId: string, enabled = true, options: UseAnalysisOptions = {}) {
  const qc = useQueryClient();
  return useQuery<SelfServiceAnalysis>({
    queryKey: ['analysis', analysisId],
    queryFn: async () => {
      const previous = qc.getQueryData<SelfServiceAnalysis>(['analysis', analysisId]);
      const res = await api.get<SelfServiceAnalysis>(`/analyses/${analysisId}`);
      if (anySettled(previous ? [previous] : [], [res.data])) {
        void qc.invalidateQueries({ queryKey: ['userProfile'] });
      }
      return res.data;
    },
    staleTime: 1_000 * 15,
    gcTime: 1_000 * 60 * 5,
    enabled: !!analysisId && enabled,
    ...(options.retry !== undefined ? { retry: options.retry } : {}),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      return isActive(data.status) ? POLL_INTERVAL : false;
    },
  });
}

// ---------------------------------------------------------------------------
// useCreateAnalysis — POST /analyses mutation
// ---------------------------------------------------------------------------

export function useCreateAnalysis() {
  const qc = useQueryClient();
  return useMutation<SelfServiceAnalysis, Error, SelfServiceAnalysisCreate>({
    mutationFn: async (payload) => {
      const res = await api.post<SelfServiceAnalysis>('/analyses', payload);
      return res.data;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['analyses', data.project_id] });
      // Un lancement consomme des comparaisons : le rappel de quota de la
      // nouvelle analyse et la rangee de quotas lisent /users/me, cache 5 minutes. Sans ca, le solde
      // affiche reste celui d'avant le lancement — la ou il est le plus
      // visible, juste apres l'action qui vient de le reduire.
      qc.invalidateQueries({ queryKey: ['userProfile'] });
    },
  });
}

// ---------------------------------------------------------------------------
// useDeleteAnalysis — DELETE /analyses/{id} mutation
// ---------------------------------------------------------------------------

export function useDeleteAnalysis(projectId: string) {
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: async (analysisId) => {
      await api.delete(`/analyses/${analysisId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['analyses', projectId] });
    },
  });
}

// ---------------------------------------------------------------------------
// useCancelAnalysis — POST /analyses/{id}/cancel mutation
// ---------------------------------------------------------------------------

/**
 * Annule une analyse PENDING/RUNNING. Le backend révoque la tâche Celery et
 * passe le statut à CANCELLED sans supprimer l'enregistrement ; une analyse
 * annulée ne consomme pas d'unité de quota.
 *
 * Seul chemin d'annulation du front : le wizard appelait auparavant
 * `fetch('/api/v2/…', { method: 'DELETE' })` — mauvais préfixe, sans jeton,
 * erreurs avalées — et la liste supprimait l'analyse au lieu de l'annuler.
 */
export function useCancelAnalysis() {
  const qc = useQueryClient();
  return useMutation<SelfServiceAnalysis, Error, string>({
    mutationFn: async (analysisId) => {
      const res = await api.post<SelfServiceAnalysis>(`/analyses/${analysisId}/cancel`);
      return res.data;
    },
    onSuccess: (data) => {
      // La réponse porte déjà le statut CANCELLED : on l'écrit tout de suite,
      // ce qui arrête aussi le polling de useAnalysis.
      qc.setQueryData(['analysis', data.id], data);
      qc.invalidateQueries({ queryKey: ['analysis', data.id] });
      qc.invalidateQueries({ queryKey: ['analyses', data.project_id] });
      // L'analyse annulée libère sa réservation dans le reste affiché.
      qc.invalidateQueries({ queryKey: ['userProfile'] });
    },
    onError: (_err, analysisId) => {
      // 409 : le worker a fini entre-temps. On relit le vrai statut.
      qc.invalidateQueries({ queryKey: ['analysis', analysisId] });
    },
  });
}

/** Message lisible pour un échec d'annulation (détail FastAPI si présent). */
export function cancelAnalysisErrorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' && detail
    ? detail
    : 'Could not cancel the analysis. Please try again.';
}

export function useAnnoDbCategories(species: string, enabled = true) {
  return useQuery<{ species: string; categories: string[] }>({
    queryKey: ['anno-db-categories', species],
    queryFn: async () => {
      const res = await api.get('/analyses/anno-db-categories', { params: { species } });
      return res.data;
    },
    staleTime: 1000 * 60 * 30, // 30 min — categories rarely change
    enabled: !!species && enabled,
  });
}
