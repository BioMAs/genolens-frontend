import type { AnalysisParams, OmicsDataType, SelfServiceAnalysisCreate } from '@/types';
import type { EnrichmentConfig } from './steps/StepAnalysisSettings';

/**
 * The `params` of `POST /analyses`, assembled from the wizard's separate settings.
 *
 * The enrichment settings live apart from the DESeq2 ones, and only the databases used to be
 * merged in: the "Enrichment FDR threshold" field was edited, summarised on screen, and never
 * sent, so every analysis kept its terms at 0.05. `enrichment_fdr` is the term cut-off (R
 * `--padj-cutoff`); `fdr` stays the DEG threshold.
 */
export function buildLaunchParams(
  deseq2Params: AnalysisParams,
  enrichmentConfig: EnrichmentConfig,
  species: string,
): AnalysisParams {
  return {
    ...deseq2Params,
    enrichment_databases: enrichmentConfig.databases,
    enrichment_fdr: enrichmentConfig.fdr,
    species,
  };
}

export interface LaunchInputs {
  projectId: string;
  analysisName: string;
  dataType: OmicsDataType;
  matrixDatasetId: string;
  samplesDatasetId: string;
  contrastsDatasetId: string;
  /** Sample-sheet column the comparisons were built on; null lets the pipeline auto-detect. */
  conditionColumn: string | null;
  /** The launch params, as `buildLaunchParams` assembles them. */
  params: AnalysisParams;
}

/**
 * The body of `POST /analyses`. The wizard's launch step and the one-page new analysis both send
 * this, so the two cannot drift apart: the grouping column rides in `params.condition_column`.
 */
export function buildLaunchRequest(inputs: LaunchInputs): SelfServiceAnalysisCreate {
  return {
    project_id: inputs.projectId,
    name: inputs.analysisName,
    data_type: inputs.dataType,
    matrix_dataset_id: inputs.matrixDatasetId,
    samples_dataset_id: inputs.samplesDatasetId,
    comparisons_dataset_id: inputs.contrastsDatasetId,
    params: { ...inputs.params, condition_column: inputs.conditionColumn },
  };
}
