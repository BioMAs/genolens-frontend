'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/utils/api';
import type { ComparisonRef } from '@/components/MultiComparisonVenn';
import type { VolcanoThresholds } from '@/utils/volcano';

export type Quadrant = 'concordant' | 'discordant' | 'specific_a' | 'specific_b' | 'ns';

export interface ScatterPoint {
  gene: string;
  gene_id: string;
  logfc_a: number;
  logfc_b: number;
  padj_a: number | null;
  padj_b: number | null;
  quadrant: Quadrant;
}

export interface ContrastScatterResult {
  dataset_id: string;
  comparison_a: { label: string; comparison_name: string };
  comparison_b: { label: string; comparison_name: string };
  thresholds: { padj: number; logfc: number };
  counts: {
    concordant: number;
    discordant: number;
    specific_a: number;
    specific_b: number;
    ns: number;
    shared: number;
    only_a: number;
    only_b: number;
  };
  correlation: {
    pearson_r: number | null;
    pearson_p: number | null;
    spearman_r: number | null;
    spearman_p: number | null;
    n: number;
  };
  points: ScatterPoint[];
}

export interface ContrastRef {
  dataset_id: string;
  comparison_name: string;
  label: string;
}

interface ApiErrorShape {
  response?: { data?: { detail?: unknown } };
}

const toContrastRef = (ref: ComparisonRef): ContrastRef => ({
  dataset_id: ref.datasetId,
  comparison_name: ref.comparisonName,
  label: ref.label,
});

/**
 * La comparaison gène à gène de deux comparaisons (log2FC contre log2FC), aux seuils de l'étude.
 * Synchrone côté serveur : la jointure et les corrélations tiennent en moins d'une seconde.
 *
 * C'est une requête, pas un appel manuel : la page Comparer lit ici les cinq chiffres et le nuage
 * lui-même (`ContrastScatter`) lit ici ce qu'il dessine, et les deux lisent la même entrée de
 * cache — une seule requête, une seule réponse, aucun second calcul. La clé porte les deux
 * comparaisons (jeu et nom) et les deux seuils : resserrer l'étude, ou changer de comparaison,
 * demande une autre réponse.
 *
 * Le chemin de l'URL est le jeu de la première comparaison : le serveur n'y vérifie que l'accès
 * au projet, et lit les deux comparaisons dans `comparison_refs`.
 */
export function useContrastScatter(
  first: ComparisonRef,
  second: ComparisonRef,
  thresholds: VolcanoThresholds
) {
  const query = useQuery({
    queryKey: [
      'contrast-scatter',
      first.datasetId,
      first.comparisonName,
      first.label,
      second.datasetId,
      second.comparisonName,
      second.label,
      thresholds.padj,
      thresholds.logfc,
    ],
    queryFn: async () => {
      const response = await api.post<ContrastScatterResult>(
        `/datasets/${first.datasetId}/logfc-scatter`,
        {
          comparison_refs: [toContrastRef(first), toContrastRef(second)],
          padj_threshold: thresholds.padj,
          logfc_threshold: thresholds.logfc,
        }
      );
      return response.data;
    },
    staleTime: 1000 * 60 * 2,
    refetchOnWindowFocus: false,
    // Un 404 (« pas de DEG ») ou un 400 ne passe pas en le redemandant.
    retry: false,
  });

  const detail = (query.error as ApiErrorShape | null)?.response?.data?.detail;
  return {
    result: query.data ?? null,
    loading: query.isPending,
    error: query.isError
      ? typeof detail === 'string'
        ? detail
        : 'Failed to compute contrast scatter'
      : null,
  };
}
