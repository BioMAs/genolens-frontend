/**
 * Reading `dataset_metadata.contrast` of a DEG dataset.
 *
 * The pipeline writes it on every new analysis (single-factor ones too) and never on the old ones,
 * so every reader goes through `contrastOf` and falls back to the comparison name on `null`. The
 * metadata comes off the wire untyped: the reader trusts nothing it does not need and returns
 * `null`, never throws, when the four fields the readers cannot do without are not there.
 */
import type { ContrastMeta, Dataset, DesignSpec } from '@/types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isStringRecord = (value: unknown): value is Record<string, string> =>
  isRecord(value) && Object.values(value).every((item) => typeof item === 'string');

/**
 * The contrast an analysis ran, or `null` for an old analysis (no metadata) or a metadata the
 * reader cannot rely on. Required: both sample lists (arrays of strings) and both side labels
 * (strings). Anything else that is missing or ill-typed is filled in, not refused.
 */
export function contrastOf(dataset: Dataset | undefined): ContrastMeta | null {
  const raw = dataset?.dataset_metadata?.contrast;
  if (!isRecord(raw)) return null;
  const { test_samples, reference_samples, test_label, reference_label } = raw;
  if (
    !isStringArray(test_samples) ||
    !isStringArray(reference_samples) ||
    typeof test_label !== 'string' ||
    typeof reference_label !== 'string'
  ) {
    return null;
  }
  const meta: ContrastMeta = {
    kind: 'pairwise',
    test: isStringRecord(raw.test) ? raw.test : {},
    reference: isStringRecord(raw.reference) ? raw.reference : {},
    label: typeof raw.label === 'string' ? raw.label : `${test_label} vs ${reference_label}`,
    test_label,
    reference_label,
    test_samples,
    reference_samples,
    n_test: typeof raw.n_test === 'number' ? raw.n_test : test_samples.length,
    n_ref: typeof raw.n_ref === 'number' ? raw.n_ref : reference_samples.length,
  };
  if (isStringArray(raw.adjusted_for)) meta.adjusted_for = raw.adjusted_for;
  return meta;
}

export interface ContrastSentence {
  /** The test side: the values of the factors that differ. */
  left: string;
  /** The reference side, same factors. */
  right: string;
  /** The values both sides share ("at T6"), or `null` when every factor differs. */
  stratum: string | null;
  /** "adjusted for donor, batch", or `null` when nothing was adjusted for. */
  adjusted: string | null;
}

const JOIN = ' · ';

/**
 * The factors of a contrast in the order they are read. `factorOrder` (the studied columns of the
 * analysis' design, an array, so its order is reliable) comes first; the keys it does not name
 * follow in alphabetical order, which is also the whole order when there is no `factorOrder`.
 *
 * The keys of `test` and `reference` cannot give the order: the metadata is stored as Postgres
 * jsonb, which returns the keys sorted by length and then by bytes, not as they were written.
 */
function orderedFactors(meta: ContrastMeta, factorOrder: string[] | undefined): string[] {
  const keys = [...new Set([...Object.keys(meta.test), ...Object.keys(meta.reference)])];
  const rank = (key: string) => {
    const index = factorOrder ? factorOrder.indexOf(key) : -1;
    return index === -1 ? Infinity : index;
  };
  return keys.sort((a, b) => {
    const [rankA, rankB] = [rank(a), rank(b)];
    if (rankA !== rankB) return rankA < rankB ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/**
 * A contrast as the sentence the reading pages print: "expo vs ctrl at T6, adjusted for donor".
 * The pieces come back apart so each page lays them out its own way.
 *
 * The factors in `test` and `reference` are compared one by one: the ones that differ make the two
 * sides, the ones that agree make the stratum. Both are listed in the order of `factorOrder` (the
 * studied columns of `analysis.params.design_spec.factors`; callers pass it when they have it),
 * then alphabetically for the factors it does not name. Without `factorOrder` the order is
 * alphabetical, which is deterministic where the stored key order is not (see `orderedFactors`).
 * When no factor differs (a metadata the builder never writes) the side labels stand in, so a side
 * is never blank.
 */
export function contrastSentence(meta: ContrastMeta, factorOrder?: string[]): ContrastSentence {
  const left: string[] = [];
  const right: string[] = [];
  const shared: string[] = [];
  for (const key of orderedFactors(meta, factorOrder)) {
    const test = meta.test[key];
    const reference = meta.reference[key];
    if (test === reference) {
      if (test) shared.push(test);
      continue;
    }
    if (test) left.push(test);
    if (reference) right.push(reference);
  }
  const differing = left.length > 0 || right.length > 0;
  return {
    left: differing ? left.join(JOIN) : meta.test_label,
    right: differing ? right.join(JOIN) : meta.reference_label,
    stratum: differing && shared.length > 0 ? shared.join(JOIN) : null,
    adjusted:
      meta.adjusted_for && meta.adjusted_for.length > 0
        ? `adjusted for ${meta.adjusted_for.join(', ')}`
        : null,
  };
}

/** What the server writes between the studied factors of a model (`INTERACTION_SIGN`). */
const CROSSED = ' × ';

/**
 * The model of a design as the server writes it: the adjustments (pairing and covariates, in the
 * order of the factors), then the studied factors crossed. `null` with no studied factor.
 *
 * The server leaves out an adjustment that adds nothing to the model once the cells are in it; the
 * design alone cannot know, so this is the formula of what was asked, used only when the run did
 * not record its own (`modelOf`).
 */
export function modelFormulaOf(spec: DesignSpec): string | null {
  const studied = spec.factors.filter((f) => f.role === 'studied').map((f) => f.column);
  if (studied.length === 0) return null;
  const adjusted = spec.factors.filter((f) => f.role !== 'studied').map((f) => f.column);
  return `~ ${[...adjusted, studied.join(CROSSED)].join(' + ')}`;
}

export interface DesignModel {
  formula: string;
  /** `null` when the run did not record it: there is no way to work it out from the design. */
  residualDf: number | null;
}

/**
 * The model an analysis was fitted with. The DEG datasets of a run record `design_used` and
 * `residual_df` (the first dataset that has a formula speaks for the run: one model serves all its
 * contrasts); without them (an older run, or datasets not loaded yet) the formula is built from
 * the design and the residual degrees of freedom are left out.
 */
export function modelOf(spec: DesignSpec, degDatasets: Dataset[] | undefined): DesignModel | null {
  for (const dataset of degDatasets ?? []) {
    const used = dataset.dataset_metadata?.design_used;
    if (typeof used !== 'string' || used === '') continue;
    const df = dataset.dataset_metadata?.residual_df;
    return { formula: used, residualDf: typeof df === 'number' && Number.isFinite(df) ? df : null };
  }
  const formula = modelFormulaOf(spec);
  return formula === null ? null : { formula, residualDf: null };
}
