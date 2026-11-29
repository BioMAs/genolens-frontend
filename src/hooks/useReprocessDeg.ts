'use client';

/**
 * Le retraitement DEG d'une comparaison : la requête, le sondage, l'état.
 *
 * Le même geste que `ComparisonDetail` (`handleReprocessDEG`) offrait dans le menu de son en-tête,
 * sorti dans un hook ; la page d'étude le porte, un par jeu DEG, dans son volet « Method and
 * quality » (`ReprocessDegAction`). Mêmes requête (`POST /datasets/{id}/reprocess`), sondage
 * (`GET /datasets/{id}` toutes les 5 s, 120 fois au plus) et messages ; pas de confirmation,
 * l'ancien menu n'en demandait pas.
 *
 * Trois écarts, qui corrigent l'ancien gestionnaire sans changer ce qu'il fait : le sondage
 * s'arrête quand la page s'en va (l'ancien tournait jusqu'à dix minutes après), un nouveau
 * départ efface le message d'échec du précédent, et un retraitement terminé redemande aussi ce
 * qu'il a changé — le nuage du volcano du jeu, le résumé de l'étude et les nuages de contrastes qui
 * le lisent —, là où l'ancien ne relisait que les jeux : la table, la lecture et Comparer comptent
 * dans ces réponses, et gardaient les anciens comptes.
 *
 * L'état vit dans l'action, que le volet garde montée une fois ouvert : le refermer puis le
 * rouvrir pendant un retraitement montre toujours « Reprocessing… ».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api from '@/utils/api';
import { isContrastScatterOfDataset } from '@/hooks/useContrastScatter';
import { DatasetStatus } from '@/types';

/** Toutes les 5 s, 10 minutes au plus : les valeurs de `ComparisonDetail`. */
const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 120;

export interface ReprocessDeg {
  /** Un retraitement est en cours : le bouton le dit, et n'en lance pas un second. */
  reprocessing: boolean;
  /** Le message du dernier échec, ou `null`. */
  error: string | null;
  start: () => void;
}

export function useReprocessDeg(datasetId: string, projectId: string): ReprocessDeg {
  const queryClient = useQueryClient();
  const [reprocessing, setReprocessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Lu par `start`, qui ne doit pas en relancer un second pendant le premier.
  const running = useRef(false);
  // La page est encore là : un sondage ne démarre pas après son départ.
  const alive = useRef(true);

  const stopPolling = useCallback(() => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  const finish = useCallback(
    (message: string | null) => {
      stopPolling();
      running.current = false;
      setReprocessing(false);
      if (message) setError(message);
    },
    [stopPolling]
  );

  /**
   * Ce qu'un retraitement terminé a changé, et que la table, la lecture et Comparer lisent depuis le
   * cache : sans cela, le bouton resterait sous les anciens comptes.
   *  - les jeux du projet, que tous les écrans partagent ;
   *  - le nuage du volcano de ce jeu, dont chaque ligne et la lecture recomptent up et down. Il se
   *    redemande même sans écran qui le montre (`refetchType: 'all'`) : `useVolcanoPoints` ne se
   *    relit pas au montage (`refetchOnMount: false`), et la lecture, pas encore ouverte, afficherait
   *    l'ancien nuage une fois marqué périmé ;
   *  - le résumé de l'étude ;
   *  - les nuages de contrastes qui lisent ce jeu, comme première ou comme seconde comparaison :
   *    redemandés eux aussi sans écran (`refetchType: 'all'`), pour la même raison que le nuage du
   *    volcano.
   */
  const refreshWhatReprocessingChanged = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['datasets', 'project', projectId] });
    void queryClient.invalidateQueries({
      queryKey: ['visualization', 'volcano-cloud', datasetId],
      refetchType: 'all',
    });
    void queryClient.invalidateQueries({ queryKey: ['project', projectId, 'summary'] });
    // Même raison que pour le nuage : aucun nuage de contrastes n'est monté sur la page d'étude, où
    // le retraitement finit, et le client de l'application ne relit rien au montage
    // (`refetchOnMount: false`, `QueryProvider`) — Comparer, ouvert ensuite, montrerait l'ancienne
    // réponse. On la redemande tout de suite, montée ou non.
    void queryClient.invalidateQueries({
      queryKey: ['contrast-scatter'],
      predicate: (query) => isContrastScatterOfDataset(query.queryKey, datasetId),
      refetchType: 'all',
    });
  }, [datasetId, projectId, queryClient]);

  const start = useCallback(() => {
    if (running.current) return;
    running.current = true;
    setReprocessing(true);
    setError(null);

    void (async () => {
      try {
        await api.post(`/datasets/${datasetId}/reprocess`);
      } catch (err) {
        console.error('Failed to reprocess dataset:', err);
        finish('Failed to start heatmap regeneration');
        return;
      }
      if (!alive.current) return;

      let polls = 0;
      timer.current = setInterval(async () => {
        try {
          polls += 1;
          const response = await api.get(`/datasets/${datasetId}`);
          if (response.data.status === DatasetStatus.READY) {
            refreshWhatReprocessingChanged();
            finish(null);
          } else if (response.data.status === DatasetStatus.FAILED) {
            finish('Heatmap regeneration failed');
          } else if (polls >= MAX_POLLS) {
            finish('Heatmap regeneration timed out after 10 minutes');
          }
        } catch (err: unknown) {
          // Comme l'ancien sondage : un délai dépassé n'est pas un échec du retraitement.
          const code = (err as { code?: string } | null)?.code;
          if (code !== 'ECONNABORTED') console.error('Polling error:', err);
        }
      }, POLL_INTERVAL_MS);
    })();
  }, [datasetId, finish, refreshWhatReprocessingChanged]);

  // Un objet stable tant que rien ne change : la page le met dans un contexte mémoïsé.
  return useMemo(() => ({ reprocessing, error, start }), [reprocessing, error, start]);
}
