/**
 * Phyto & positioning add-on of a comparison (part of the CosmOmics add-on).
 *
 * Every number here is computed by the backend; the frontend only lays it out.
 */

export type PhytoStatus = 'pending' | 'running' | 'done' | 'failed';

export interface PhytoParams {
  organisms: string[];
  claim_x: string;
  claim_y: string;
  n_top: number;
  referential_version?: string | null;
  signature_db_version?: string | null;
  module_version?: string | null;
}

export interface PhytoReferenceRank {
  reference: string;
  class: string;
  source: string;
  species: string;
  score: number;
  q: number;
  n_genes_driving: number;
  omicskin_active: boolean;
}

export interface PhytoReviewFlag {
  type: string;
  references: string[];
  q: number[];
  shared_genes_example: string[];
  suggested_action: string;
}

export interface PhytoExpectedRow {
  organism: string;
  compound: string;
  gene: string;
  axis: string;
  evidence: string;
  expected: 'up' | 'down' | '';
  pchembl: number | null;
  observed: string | null;
  log2FC: number | null;
  padj: number | null;
  reading: string;
  /** DOIs, ' ; '-separated. */
  occurrence_refs: string;
  compound_flag: string | null;
}

export interface PhytoAxis {
  axis: string;
  genes_in_axis: number;
  detected: number;
  up: [string, number][];
  down: [string, number][];
  engagement: number | string | null;
  direction: string | null;
}

export interface PhytoNearestReference {
  reference: string;
  class: string;
  x: number;
  y: number;
  q: number;
}

export type CosingEntry = string | Record<string, unknown>;

export interface PhytoPayload {
  meta: {
    label: string;
    cell_model: string;
    organisms: string[];
    referential_version: string;
    signature_db_version: string;
    deg_up: number;
    deg_down: number;
    query_genes_up: number;
    query_genes_down: number;
    licences: Record<string, string>;
  };
  section_expected_vs_observed: {
    summary: {
      organisms_found: string[];
      organisms_missing: string[];
      skin_active_compounds_per_organism: Record<string, number>;
      n_compounds_with_skin_evidence: number;
      directional_predictions_testable: number;
      consistent: number;
      opposite: number;
      not_reproduced: number;
    };
    rows: PhytoExpectedRow[];
  };
  section_positioning: {
    n_references: number;
    top_mimics: PhytoReferenceRank[];
    top_reversers: PhytoReferenceRank[];
    top_natural_actives_mimic: PhytoReferenceRank[];
    top_natural_actives_reverse: PhytoReferenceRank[];
    review_flag: PhytoReviewFlag | null;
  };
  section_axes: {
    axes: PhytoAxis[];
    figure_claims: [string, string];
    client_position: [number | null, number | null];
    nearest_references: PhytoNearestReference[];
  };
  section_regulatory: {
    organisms: { organism: string; cosing_entries: CosingEntry[] }[];
    /**
     * Either the compounds the declared organisms are documented to contain, or — when the
     * analysis declares none — the natural actives the signature was matched with, which carry
     * their reference and the direction of the match. `constituents_source` tells the two apart;
     * a payload computed before 2026-12-16 carries neither key and is always the first kind.
     */
    constituents: {
      compound: string;
      cosing: string;
      reference?: string;
      direction?: 'resembles' | 'reverses';
      score?: number;
      q?: number;
    }[];
    constituents_source?: 'inci_organisms' | 'matched_actives';
    constituents_considered?: number;
    regulation: string;
  };
}

export interface PhytoResultSummary {
  id: string | number;
  status: PhytoStatus;
  origin: 'imported' | 'computed';
  error: string | null;
  params: PhytoParams;
  finished_at: string | null;
  status_url: string;
  payload?: PhytoPayload;
  figures?: { proximity_map: string; claims_map: string };
  tables?: {
    expected_vs_observed: string;
    connectivity_best_per_reference: string;
    claims_map_positions: string;
  };
  proximity_url?: string;
  claims_map_url?: string;
}

/**
 * Where the set-up comes from: a pipeline delivery (organisms, dossier pages, decisions), or
 * GenoLens itself from the comparison's own DE table (closest actives only, nothing to validate).
 */
export type PhytoSource = 'delivery' | 'genolens';

export interface PhytoContrast {
  comparison_name: string;
  source: PhytoSource;
  label: string;
  short_label: string | null;
  cell_model: string;
  inci: string;
  organisms: string[];
  organisms_proposed_from_inci: string[];
  organisms_validated: boolean;
  organisms_validated_at: string | null;
  claim_x: string;
  claim_y: string;
  n_top: number;
  review_flag_decision: string | null;
  review_flag_decided_at: string | null;
}

export type PhytoAddonState =
  | {
      configured: false;
      data_installed: boolean;
      /** GenoLens can set the add-on up from the comparison's own DE table (first POST). */
      can_start?: boolean;
    }
  | {
      configured: true;
      data_installed: boolean;
      claims: string[];
      contrast: PhytoContrast;
      can_decide: boolean;
      current: PhytoResultSummary | null;
      shown: PhytoResultSummary | null;
      export_blockers: string[];
    };

export type PhytoConfigured = Extract<PhytoAddonState, { configured: true }>;

export interface PhytoComputeRequest {
  organisms: string[];
  claim_x: string;
  claim_y: string;
  n_top: number;
}

export interface PhytoProximityPoint {
  signature: string;
  reference: string;
  class: string;
  source: string;
  species: string;
  score: number;
  q: number;
  n_genes_driving: number;
  /** Driving genes, capped at 40 by the backend. */
  genes: string[];
  n_genes: number;
  omicskin_active: boolean;
}

export interface PhytoProximity {
  points: PhytoProximityPoint[];
}

export interface PhytoClaimsMap {
  claims: [string, string];
  client_position: [number | null, number | null];
  nearest_references: PhytoNearestReference[];
  points: { reference: string; class: string; x: number; y: number; q: number }[];
}

/** A compound of the phyto graph, as the card of a close active shows it. */
export interface PhytoCompound {
  name: string;
  pubchem_cid: number | null;
  chembl_ids: string[];
  inchikey: string | null;
  chemical_class: string | null;
  chemical_superclass: string | null;
  /** Doubt on the plant occurrence (approved or synthetic drug), in English. */
  occurrence_flag: string | null;
  skin_categories: string[];
  /** Duke activities, by skin category. */
  activities: { category: string; activities: string[] }[];
  targets: { gene: string; pchembl: number | null; n_publications: number }[];
  plants: {
    plant: string;
    family: string | null;
    traditional_skin_uses: string | null;
    sources: string | null;
    doi: string[];
  }[];
  n_plants: number;
  cosing: { entry: string; annex: string | null }[];
  /** API path of the 2D structure (PubChem), fetched through the client. */
  structure_url?: string;
}

/** Card of one reference the result lists. */
export interface PhytoActiveCard {
  reference: PhytoReferenceRank & {
    /** The client's genes that drive the score, capped at 40. */
    genes: string[];
    n_genes: number;
  };
  /** Null when the reference is not a compound of the phyto graph (a drug or a stimulus). */
  compound: PhytoCompound | null;
  /** The claims its signature moves most, strongest first. Empty for a result computed before
   * the claim table existed (recompute to fill it). */
  claims: PhytoActiveClaim[];
}

/** One OmicSkin claim for one reference, next to the tested ingredient's own score. */
export interface PhytoActiveClaim {
  claim: string;
  /** Share of the claim's pathway genes moved in its favour, −1 to 1 (0.02 is already high). */
  score: number;
  /** Share of the reference signatures this score beats, 0 to 1. */
  rank: number | null;
  ingredient_score: number | null;
  ingredient_rank: number | null;
  supports: boolean;
}
