import type { AnalysisParams } from '@/types';

/**
 * Les valeurs de départ des réglages de méthode, et la forme des réglages d'enrichissement.
 *
 * Sorties de l'ancien écran de réglages (`StepAnalysisSettings`, retiré) sans changer une valeur :
 * `MethodFields` et `launchParams` en ont besoin, et elles ne doivent pas dépendre d'un écran.
 */

export const DEFAULT_DESEQ2_PARAMS: AnalysisParams = {
  design:     'auto',
  fdr:        0.05,
  min_log2fc: Math.log2(1.5),
  min_reads:  100_000,
  min_genes:  500,
  min_count:  10,
  min_reps:   'auto',
  threads:    1,
  de_method:  'all',
};

export interface EnrichmentConfig {
  databases: string[] | null;  // null = all available databases
  fdr: number;
}

export const DEFAULT_ENRICHMENT: EnrichmentConfig = {
  databases: null,  // use all by default
  fdr:       0.05,
};
