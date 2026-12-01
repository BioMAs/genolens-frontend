export interface Project {
  id: string;
  name: string;
  description?: string;
  owner_id: string;
  species: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectListResponse {
  items: Project[];
  total: number;
  page: number;
  page_size: number;
}

export enum DatasetType {
  MATRIX = 'MATRIX',
  METADATA = 'METADATA',
  METADATA_SAMPLE = 'METADATA_SAMPLE',
  METADATA_CONTRAST = 'METADATA_CONTRAST',
  DEG = 'DEG',
  ENRICHMENT = 'ENRICHMENT'
}

export enum DatasetStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  READY = 'READY',
  FAILED = 'FAILED',
  ARCHIVED = 'ARCHIVED'
}

export interface Dataset {
  id: string;
  project_id: string;
  name: string;
  description?: string;
  type: DatasetType;
  status: DatasetStatus;
  created_at: string;
  updated_at: string;
  error_message?: string;
  dataset_metadata?: Record<string, unknown>;
  raw_file_path?: string;
  column_mapping?: Record<string, string>;
}

export interface DatasetQueryResponse {
  columns: string[];
  data: Record<string, unknown>[];
  total_rows: number;
  returned_rows: number;
}

export interface GEODataset {
  uid: string;
  accession: string;
  title: string;
  summary: string;
  organism: string;
  samples_n: number;
  platform: string;
  type: string;
  pub_date: string;
  geo_link: string;
}

export interface GeoSearchResponse {
  total: number;
  ids: string[];
  datasets: GEODataset[];
  query: string;
  db: string;
}

export interface GeoImportResponse {
  matrix_dataset_id: string;
  samples_dataset_id: string;
  status: DatasetStatus;
  message: string;
}

/** A signed-in session of the account, as `GET /auth/sessions` lists it. */
export interface AuthSessionInfo {
  id: string;
  created_at: string;
  last_used_at: string;
  ip: string | null;
  user_agent: string | null;
  /** The session this very request belongs to. */
  current: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  role: string;
  subscription_plan: string;
  ai_interpretations_used: number;
  ai_tokens_purchased: number;
  ai_tokens_used: number;
  full_name?: string;
  /** Two-factor authentication state, served by /users/me. */
  mfa_enabled?: boolean;
  /** Unused recovery codes left; `null` when two-factor authentication is off. */
  recovery_codes_remaining?: number | null;
  // Quota d'analyses, servi par /users/me (UserSelf). L'unité est l'analyse :
  // une analyse coûte une unité, quel que soit son nombre de contrastes.
  analyses_used_this_month?: number;
  analyses_quota?: number | null;
  analyses_remaining?: number | null;
  max_projects?: number | null;
  max_datasets_per_project?: number | null;
  /** Projets POSSÉDÉS (pas possédés-ou-partagés) — le prédicat qu'applique la limite backend. */
  project_count?: number;
  can_use_ai?: boolean;
  can_use_multi_comparison?: boolean;
  can_export_advanced?: boolean;
  /**
   * Account lifecycle, served by /users/me. `status` drives the hard block
   * (suspended / cancelled, handled by the axios interceptor -> /suspended);
   * `subscription_expired` drives read-only mode.
   */
  status?: 'pending' | 'active' | 'suspended' | 'cancelled';
  subscription_ends_at?: string | null;
  /**
   * Computed server-side, deliberately. The end date is an ISO string written by
   * two callers with different formats, and the comparison rule lives in
   * backend/app/api/deps/account_state.py — the same code that refuses the
   * request. Re-deriving it here would be a second implementation free to drift
   * from the one that actually decides.
   */
  subscription_expired?: boolean;
  /** Cosmetics add-on module, unlocked per-user by an admin (from /users/me). */
  has_cosmetics_module?: boolean;
  /** Report customization add-on module, unlocked per-user by an admin (from /users/me). */
  has_report_customization?: boolean;
  /** Scientific tools add-on module, unlocked per-user by an admin (from /users/me). */
  has_scientific_module?: boolean;
  /** Drug Discovery add-on module, unlocked per-user by an admin (from /users/me). */
  has_drug_discovery_module?: boolean;
  /**
   * Demo account, set by an admin. Orthogonal to the plan: a demo account keeps
   * its plan (usually TEAM), with an end date, an AI request cap and a dataset
   * cap (served through `analyses_quota`, never reset monthly for a demo).
   *
   * All four fields are optional so this frontend can ship before the backend.
   * An absent field never blocks anything: absent `is_demo` reads as false and
   * absent `ai_requests_limit` as "no cap". The backend is the authority.
   */
  is_demo?: boolean;
  /** `null` = no AI cap. */
  ai_requests_limit?: number | null;
  ai_requests_used?: number;
  /** `null` = no AI cap. */
  ai_requests_remaining?: number | null;
}

export interface EnrichmentResult {
  id: string;
  pathway_id: string;
  pathway_name: string;
  category: string;
  description?: string;
  gene_count: number;
  pvalue: number;
  padj: number;
  gene_ratio?: string;
  bg_ratio?: string;
  regulation: string;
  genes?: string[];
}

export interface GOTreeNode {
  go_id: string;
  go_name: string;
  namespace: string;
  level: number | null;
  is_enriched: boolean;
  pvalue?: number | null;
  fdr?: number | null;
  enrichment_ratio?: number | null;
  gene_count?: number | null;
  genes?: string[];
  children: GOTreeNode[];
}

export interface GOHierarchyResponse {
  biological_process: GOTreeNode[];
  molecular_function: GOTreeNode[];
  cellular_component: GOTreeNode[];
}

export interface DailyLoginCount {
  date: string;
  count: number;
}

export interface RecentLoginEvent {
  user_id: string;
  email: string | null;
  full_name: string | null;
  created_at: string;
}

export interface LoginStatsResponse {
  daily_counts: DailyLoginCount[];
  active_today: number;
  active_7_days: number;
  active_30_days: number;
  recent_events: RecentLoginEvent[];
}

// ---------------------------------------------------------------------------
// Self-service DESeq2 analyses
// ---------------------------------------------------------------------------

export enum SelfServiceAnalysisStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  DONE = 'DONE',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export type OmicsDataType = 'transcriptomics' | 'proteomics' | 'lipidomics';

/** Multi-factor design (module science): the plan the user builds and the server checks. */
export type DesignRole = 'studied' | 'covariate' | 'pairing';

export interface DesignFactor {
  column: string;
  role: DesignRole;
  reference?: string;
  type?: 'categorical' | 'numeric';
}

export interface DesignContrast {
  name: string;
  kind: 'pairwise';
  test: Record<string, string>;
  reference: Record<string, string>;
}

export interface DesignSpec {
  version: 1;
  factors: DesignFactor[];
  contrasts: DesignContrast[];
}

export interface DesignProblem {
  code: string;
  msg: string;
  blocking: boolean;
  column: string | null;
  contrast: string | null;
}

/** The server's reading of a `DesignSpec` against the sample sheet (`POST /analyses/design-check`). */
export interface DesignCheck {
  sample_id_column: string;
  columns: { column: string; levels: string[]; n_missing: number; numeric: boolean }[];
  cells: { id: string; label: string; levels: Record<string, string>; n: number }[];
  formula: string;
  adjusted_for: string[];
  n_samples: number;
  residual_df: number | null;
  excluded_samples: string[];
  contrasts: { name: string; label: string; estimable: boolean; n_test: number; n_ref: number }[];
  problems: DesignProblem[];
  ok: boolean;
}

/** `dataset_metadata.contrast` of a DEG dataset: what was compared, written by the pipeline. */
export interface ContrastMeta {
  kind: 'pairwise';
  test: Record<string, string>;
  reference: Record<string, string>;
  label: string;
  test_label: string;
  reference_label: string;
  test_samples: string[];
  reference_samples: string[];
  n_test: number;
  n_ref: number;
  adjusted_for?: string[];
}

export interface AnalysisParams {
  design: 'auto' | 'condition' | 'batch_condition';
  fdr: number;
  min_log2fc: number;
  min_reads: number;
  min_genes: number;
  min_count: number;
  /** Samples that must reach `min_count` for a gene to be kept. 'auto' = the smallest compared
   *  group (edgeR::filterByExpr), so a gene expressed in a single condition survives. */
  min_reps: number | 'auto';
  threads: number;
  enrichment_databases?: string[] | null;
  /** Adjusted p-value under which an enriched term is kept. Distinct from `fdr` (DEG selection). */
  enrichment_fdr?: number;
  species?: string;
  de_method?: 'deseq2' | 'limma' | 'edger' | 'all';
  /** Sample-sheet column the comparisons were built on (wizard contrast builder).
   *  Omitted/null → the R pipeline auto-detects condition/group/groupe/treatment/genotype. */
  condition_column?: string | null;
  /** Multi-factor design (several factors mode). Sent instead of `comparisons_dataset_id`. */
  design_spec?: DesignSpec | null;
}

export interface ProgressLogEntry {
  step: string;
  message?: string;
  timestamp: string;
}

/** A contrast of a multi-factor design the pipeline did not run (`intermediate_dataset_ids`). */
export interface SkippedContrast {
  name: string;
  label: string;
  skip_reason: 'not_estimable' | 'empty_cell';
  /** An English sentence naming the contrast and what made it impossible. */
  skip_message: string;
}

export interface SelfServiceAnalysis {
  id: string;
  project_id: string;
  name: string;
  data_type: OmicsDataType;
  status: SelfServiceAnalysisStatus;
  matrix_dataset_id: string | null;
  samples_dataset_id: string | null;
  comparisons_dataset_id: string | null;
  params: AnalysisParams;
  result_dataset_ids: string[];
  intermediate_dataset_ids: {
    vst?: string;
    normalized?: string;
    umap?: string;
    /** Several factors mode: the contrasts of the design that were not run, and why. */
    skipped_contrasts?: SkippedContrast[];
  };
  celery_task_id: string | null;
  current_step: string | null;
  progress_log: ProgressLogEntry[];
  error_message: string | null;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface SelfServiceAnalysisCreate {
  project_id: string;
  name: string;
  data_type: OmicsDataType;
  matrix_dataset_id: string;
  samples_dataset_id: string;
  /** Absent in several factors mode: the contrasts come from `params.design_spec`. */
  comparisons_dataset_id?: string;
  params: AnalysisParams;
}

export interface SelfServiceAnalysisListResponse {
  items: SelfServiceAnalysis[];
  total: number;
}


