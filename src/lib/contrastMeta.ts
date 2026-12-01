/**
 * Reading `dataset_metadata.contrast` of a DEG dataset.
 *
 * The pipeline writes it on every new analysis (single-factor ones too) and never on the old ones,
 * so every reader goes through `contrastOf` and falls back to the comparison name on `null`. The
 * metadata comes off the wire untyped: the reader trusts nothing it does not need and returns
 * `null`, never throws, when the four fields the readers cannot do without are not there.
 */
import type { ContrastMeta, Dataset } from '@/types';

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
 * A contrast as the sentence the reading pages print: "expo vs ctrl at T6, adjusted for donor".
 * The pieces come back apart so each page lays them out its own way.
 *
 * The factors in `test` and `reference` are compared one by one, in the order the design declared
 * them: the ones that differ make the two sides, the ones that agree make the stratum. When none
 * differs (a metadata the builder never writes) the side labels stand in, so a side is never blank.
 */
export function contrastSentence(meta: ContrastMeta): ContrastSentence {
  const keys = [...Object.keys(meta.test), ...Object.keys(meta.reference).filter((k) => !(k in meta.test))];
  const left: string[] = [];
  const right: string[] = [];
  const shared: string[] = [];
  for (const key of keys) {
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
