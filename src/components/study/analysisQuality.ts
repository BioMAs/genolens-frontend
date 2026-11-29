/**
 * Ce qu'une analyse terminée a laissé derrière elle, retrouvé parmi les jeux de l'étude : sa
 * matrice normalisée (VST), sa feuille d'échantillons, son rapport de qualité, ses jeux DEG.
 *
 * Sorti tel quel d'`AnalysisResultsHub` (la page d'analyse, qui redirige désormais vers l'étude
 * et que le lot 7 supprime) : les mêmes règles de repli, que la page d'étude applique à chaque
 * analyse prête.
 */

import type { QCReport } from '@/components/analyses/PreprocessingResults';
import type { DegSource } from '@/hooks/useDegPatterns';
import type { ComparisonSummary } from '@/hooks/useProjectData';
import { DatasetType, type Dataset, type SelfServiceAnalysis } from '@/types';

export function isQCReport(value: unknown): value is QCReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<QCReport>;
  return (
    typeof report.total_input_samples === 'number' &&
    typeof report.samples_passed === 'number' &&
    typeof report.samples_removed === 'number' &&
    typeof report.genes_before_filter === 'number' &&
    typeof report.genes_after_filter === 'number'
  );
}

/**
 * La matrice VST de l'analyse (l'ACP en est tirée) : celle que l'analyse nomme, sinon une matrice
 * `source: 'vst'` rattachée à l'analyse.
 */
export function vstDatasetOf(analysis: SelfServiceAnalysis, datasets: Dataset[]): Dataset | undefined {
  const vstId = analysis.intermediate_dataset_ids?.vst;
  if (vstId) return datasets.find((d) => d.id === vstId);
  return datasets.find(
    (d) =>
      d.type === DatasetType.MATRIX &&
      d.dataset_metadata?.source === 'vst' &&
      d.dataset_metadata?.analysis_id === analysis.id
  );
}

/** La feuille d'échantillons de l'analyse : elle colore l'ACP par condition. */
export function samplesDatasetOf(
  analysis: SelfServiceAnalysis,
  datasets: Dataset[]
): Dataset | undefined {
  const id = analysis.samples_dataset_id;
  return id ? datasets.find((d) => d.id === id) : undefined;
}

/** Le rapport de qualité, rangé dans les métadonnées de la VST, sinon de la matrice normalisée. */
export function qcReportOf(analysis: SelfServiceAnalysis, datasets: Dataset[]): QCReport | null {
  const vstReport = vstDatasetOf(analysis, datasets)?.dataset_metadata?.qc_report;
  if (isQCReport(vstReport)) return vstReport;
  const normalizedId = analysis.intermediate_dataset_ids?.normalized;
  if (normalizedId) {
    const normalizedReport = datasets.find((d) => d.id === normalizedId)?.dataset_metadata?.qc_report;
    return isQCReport(normalizedReport) ? normalizedReport : null;
  }
  return null;
}

/**
 * Les jeux d'une analyse : ceux qu'elle a enregistrés (`result_dataset_ids`), plus ceux qui la
 * nomment dans leurs métadonnées (une analyse dont la liste n'a jamais été remplie).
 */
export function belongsToAnalysis(dataset: Dataset, analysis: SelfServiceAnalysis): boolean {
  return (
    (analysis.result_dataset_ids ?? []).includes(dataset.id) ||
    dataset.dataset_metadata?.analysis_id === analysis.id
  );
}

/** La matrice d'expression de l'analyse (celle de « DEG patterns »). */
export function matrixDatasetOf(
  analysis: SelfServiceAnalysis,
  datasets: Dataset[]
): Dataset | undefined {
  const id = analysis.matrix_dataset_id;
  return id ? datasets.find((d) => d.id === id) : undefined;
}

/**
 * Les sources DEG de l'analyse, une par comparaison : les comparaisons de l'étude dont le jeu
 * appartient à l'analyse (`result_dataset_ids`, ou un jeu qui la nomme). La règle de la page
 * d'analyse, qui n'en prenait jamais d'une autre analyse.
 */
export function analysisDegSources(
  analysis: SelfServiceAnalysis,
  comparisons: ComparisonSummary[],
  datasets: Dataset[]
): DegSource[] {
  const ids = new Set<string>(analysis.result_dataset_ids ?? []);
  for (const d of datasets) {
    if (d.dataset_metadata?.analysis_id === analysis.id) ids.add(d.id);
  }
  return comparisons
    .filter((c) => ids.has(c.dataset_id))
    .map((c) => ({ dataset_id: c.dataset_id, comparison_name: c.name }));
}
