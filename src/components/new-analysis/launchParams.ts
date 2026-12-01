import type {
  AnalysisParams,
  DesignSpec,
  OmicsDataType,
  SelfServiceAnalysisCreate,
} from '@/types';
import type { EnrichmentConfig } from './methodDefaults';

/**
 * The `params` of `POST /analyses`, assembled from the separate method settings.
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
  /** The built or uploaded contrasts; null when none is chosen (several factors mode). */
  contrastsDatasetId: string | null;
  /** The multi-factor design; when set, it is the only source of the comparisons. */
  designSpec: DesignSpec | null;
  /** Sample-sheet column the comparisons were built on; null lets the pipeline auto-detect. */
  conditionColumn: string | null;
  /** The launch params, as `buildLaunchParams` assembles them. */
  params: AnalysisParams;
}

/**
 * The body of `POST /analyses`, sent by the one-page new analysis: the grouping column rides in
 * `params.condition_column`.
 *
 * It carries one mode's data only. With a `designSpec` the comparisons come from
 * `params.design_spec`: the request has no `comparisons_dataset_id` and no `condition_column`,
 * whatever else the page still holds from another mode. Without one, the single-factor request is
 * what it always was.
 */
export function buildLaunchRequest(inputs: LaunchInputs): SelfServiceAnalysisCreate {
  const base = {
    project_id: inputs.projectId,
    name: inputs.analysisName,
    data_type: inputs.dataType,
    matrix_dataset_id: inputs.matrixDatasetId,
    samples_dataset_id: inputs.samplesDatasetId,
  };

  if (inputs.designSpec) {
    // The grouping column belongs to the single-factor modes: drop it even if `params` carries one.
    const params = { ...inputs.params, design_spec: inputs.designSpec };
    delete params.condition_column;
    return { ...base, params };
  }

  return {
    ...base,
    ...(inputs.contrastsDatasetId !== null && { comparisons_dataset_id: inputs.contrastsDatasetId }),
    params: { ...inputs.params, condition_column: inputs.conditionColumn },
  };
}
