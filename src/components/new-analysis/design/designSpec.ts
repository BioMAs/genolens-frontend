import type { DesignContrast, DesignFactor, DesignRole, DesignSpec } from '@/types';

/**
 * Pure helpers behind the multi-factor design builder: roles, cell-vs-cell contrasts and their names.
 *
 * Every function returns a new spec and never mutates its input. Contrast `test` / `reference`
 * hold the raw level strings from the sample sheet (so "06" stays "06"); only the `name` is
 * sanitised.
 */

/** The backend refuses more contrasts than this in one analysis. */
export const MAX_CONTRASTS = 50;

/** Backend pattern: `^[A-Za-z0-9][A-Za-z0-9._+-]{0,99}$`. */
const MAX_NAME_LENGTH = 100;

/** Stands in for a level that has nothing left once sanitised (e.g. "§"). */
const PLACEHOLDER = 'x';

/**
 * How a control level is usually written, compared in lower case on the trimmed level. Only whole
 * words: "ctrl_2" or "control group" are not guessed at.
 */
const CONTROL_NAMES = new Set([
  'ctrl',
  'control',
  'vehicle',
  'veh',
  'mock',
  'wt',
  'wildtype',
  'wild-type',
  'untreated',
  'baseline',
  'placebo',
  'dmso',
  't0',
  '0',
]);

/**
 * A name is a path segment of the reading page. The middleware serves anything that ends like
 * one of these as a static file (`src/middleware.ts` matcher), so the page would never render.
 */
const STATIC_FILE_EXTENSION = /\.(?:ico|png|jpe?g|gif|webp|svg|txt|xml|webmanifest|js|css|map|woff2?)$/i;

export function emptySpec(): DesignSpec {
  return { version: 1, factors: [], contrasts: [] };
}

function studiedColumns(factors: DesignFactor[]): string[] {
  return factors.filter((f) => f.role === 'studied').map((f) => f.column);
}

function hasExactlyKeys(record: Record<string, string>, columns: string[]): boolean {
  const keys = new Set(Object.keys(record));
  return keys.size === columns.length && columns.every((c) => keys.has(c));
}

/** Natural order for display ("T6" before "T24"); the values themselves are never touched. */
export function inDisplayOrder(levels: string[]): string[] {
  return [...levels].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/**
 * The reference a studied factor starts with: the first level (in the order given, the sheet's)
 * that reads like a control, otherwise the first level of the list the user sees (display order).
 * The sheet's first appearance is no baseline: "expo" can come before "ctrl", and every contrast
 * would then silently flip.
 */
export function defaultReference(levels: string[]): string | undefined {
  const control = levels.find((level) => CONTROL_NAMES.has(level.trim().toLowerCase()));
  return control ?? inDisplayOrder(levels)[0];
}

function makeFactor(column: string, role: DesignRole, levels: string[]): DesignFactor {
  if (role === 'studied') {
    const reference = defaultReference(levels);
    return reference !== undefined ? { column, role, reference } : { column, role };
  }
  if (role === 'covariate') return { column, role, type: 'categorical' };
  return { column, role };
}

/**
 * Gives `column` a role, or removes it with `null`. The column goes last, so the studied factors
 * keep the order in which they were chosen. A contrast only means something for the exact set of
 * studied factors it was built on, so those that no longer have exactly the studied keys are dropped.
 */
export function setRole(
  spec: DesignSpec,
  column: string,
  role: DesignRole | null,
  levels: string[],
): DesignSpec {
  const others = spec.factors.filter((f) => f.column !== column);
  const factors = role === null ? others : [...others, makeFactor(column, role, levels)];
  const studied = studiedColumns(factors);
  const contrasts = spec.contrasts.filter(
    (c) => hasExactlyKeys(c.test, studied) && hasExactlyKeys(c.reference, studied),
  );
  return { ...spec, factors, contrasts };
}

/**
 * Moves a studied factor's reference to `level`, keeping its place among the factors. `setRole`
 * cannot do it: it resets the reference to the first level and sends the column last. The contrasts
 * stay as they are, since each one names its own cells.
 */
export function setReference(spec: DesignSpec, column: string, level: string): DesignSpec {
  return {
    ...spec,
    factors: spec.factors.map((f) =>
      f.column === column && f.role === 'studied' ? { ...f, reference: level } : f,
    ),
  };
}

/** Reads an "Adjust for" column as categorical or as a number. Any other role is left alone. */
export function setCovariateType(
  spec: DesignSpec,
  column: string,
  type: NonNullable<DesignFactor['type']>,
): DesignSpec {
  return {
    ...spec,
    factors: spec.factors.map((f) =>
      f.column === column && f.role === 'covariate' ? { ...f, type } : f,
    ),
  };
}

/** One studied factor plus a covariate or a pairing column: only "level vs reference" makes sense. */
export function canAdjustOnly(spec: DesignSpec): boolean {
  return studiedColumns(spec.factors).length === 1 && spec.factors.some((f) => f.role !== 'studied');
}

/** One studied factor and nothing to adjust for: the single-factor builder does this better. */
export function needsOneFactorBuilder(spec: DesignSpec): boolean {
  return studiedColumns(spec.factors).length === 1 && spec.factors.every((f) => f.role === 'studied');
}

/**
 * A level that survives the contrast-name pattern: the micro signs read as "u" ("10 µM" gives
 * "10-uM", not "10-M"), the other illegal runs become "-". A level with no letter or digit left is
 * replaced by a placeholder. A symbol at its start is kept: only the start of the whole name is
 * cleaned (`startAtAlphanumeric`), so a level "-1" stays "-1" after "_vs_".
 */
function sanitizeValue(value: string): string {
  const cleaned = value
    .replace(/[µμ]/g, 'u')
    .replace(/[^A-Za-z0-9._+-]+/g, '-')
    .replace(/-{2,}/g, '-');
  return /[A-Za-z0-9]/.test(cleaned) ? cleaned : PLACEHOLDER;
}

/** The name pattern wants a letter or a digit first. */
function startAtAlphanumeric(name: string): string {
  return name.replace(/^[^A-Za-z0-9]+/, '') || PLACEHOLDER;
}

/** Cuts a name to `limit` characters. One that then ends like a static file gets "-x" appended. */
function fitName(name: string, limit: number = MAX_NAME_LENGTH): string {
  const cut = name.slice(0, limit);
  return STATIC_FILE_EXTENSION.test(cut) ? `${cut.slice(0, limit - 2)}-x` : cut;
}

/**
 * `<testDiff>_vs_<refDiff>[_at_<shared>]`: the factors that differ, then those held in common.
 * Several values on one side are joined with "-" (`expo-T6_vs_ctrl-T0`).
 */
export function contrastName(
  test: Record<string, string>,
  reference: Record<string, string>,
  studied: string[],
): string {
  const differing = studied.filter((c) => test[c] !== reference[c]);
  const shared = studied.filter((c) => test[c] === reference[c]);
  const side = (values: Record<string, string>, columns: string[]): string =>
    columns.length > 0 ? columns.map((c) => sanitizeValue(values[c] ?? '')).join('-') : PLACEHOLDER;

  const name = `${side(test, differing)}_vs_${side(reference, differing)}`;
  return fitName(startAtAlphanumeric(shared.length > 0 ? `${name}_at_${side(test, shared)}` : name));
}

/**
 * A contrast the user picked cell by cell. The factors are the keys of `test`, which the builder
 * fills with every studied factor.
 */
export function manualContrast(
  test: Record<string, string>,
  reference: Record<string, string>,
): DesignContrast {
  return {
    name: contrastName(test, reference, Object.keys(test)),
    kind: 'pairwise',
    test: { ...test },
    reference: { ...reference },
  };
}

/**
 * Each non-reference level of `x` against `x`'s reference, once per level of `y` (or once when `y`
 * is null). `levels` lists the levels of each column, in the order the sample sheet gives them.
 *
 * Every studied factor other than `x` and `y` is held at its reference level. With three studied
 * factors the third one therefore stays at its reference in every generated contrast: the user
 * asked for "x within y", not for a slice of the third factor, and a contrast needs a value for
 * every studied factor (the server rejects any that lacks one).
 */
export function eachVsReferenceWithin(
  spec: DesignSpec,
  levels: Record<string, string[]>,
  x: string,
  y: string | null,
): DesignContrast[] {
  const studied = spec.factors.filter((f) => f.role === 'studied');
  const columns = studied.map((f) => f.column);
  if (!columns.includes(x) || (y !== null && !columns.includes(y))) return [];

  const references: Record<string, string> = {};
  for (const factor of studied) {
    const reference = factor.reference ?? levels[factor.column]?.[0];
    if (reference === undefined) return [];
    references[factor.column] = reference;
  }

  // "x within x" has no meaning: read it as "x on its own".
  const within = y === x ? null : y;
  const withinLevels: Array<string | null> = within === null ? [null] : (levels[within] ?? []);
  const contrasts: DesignContrast[] = [];

  for (const withinLevel of withinLevels) {
    for (const level of levels[x] ?? []) {
      if (level === references[x]) continue;
      const held: Record<string, string> = { ...references };
      if (within !== null && withinLevel !== null) held[within] = withinLevel;
      const test = { ...held, [x]: level };
      const reference = { ...held, [x]: references[x] };
      contrasts.push({
        name: contrastName(test, reference, columns),
        kind: 'pairwise',
        test,
        reference,
      });
    }
  }
  return contrasts;
}

/**
 * Appends `-2`, `-3`... to the later duplicates of a name; the first one keeps it. The base is cut
 * to leave room for the suffix, and a name carried by another contrast is never reused.
 */
export function dedupeNames(contrasts: DesignContrast[]): DesignContrast[] {
  const reserved = new Set(contrasts.map((c) => c.name));
  const taken = new Set<string>();

  return contrasts.map((contrast) => {
    let name = contrast.name;
    for (let n = 2; taken.has(name); n += 1) {
      const suffix = `-${n}`;
      const candidate = `${contrast.name.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`;
      if (!reserved.has(candidate)) name = candidate;
    }
    taken.add(name);
    return name === contrast.name ? contrast : { ...contrast, name };
  });
}

function sortedEntries(record: Record<string, string>): Array<[string, string]> {
  return Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Same cells on both sides, whatever the order of the keys. A contrast and its reverse differ. */
function cellsKey(contrast: DesignContrast): string {
  return JSON.stringify([sortedEntries(contrast.test), sortedEntries(contrast.reference)]);
}

/**
 * Appends `list` to the spec's contrasts. A contrast already present (same test and reference
 * cells) is skipped, names are made unique, and nothing is added past `MAX_CONTRASTS`.
 */
export function addContrasts(spec: DesignSpec, list: DesignContrast[]): DesignSpec {
  const merged = [...spec.contrasts];
  const seen = new Set(merged.map(cellsKey));

  for (const contrast of list) {
    if (merged.length >= MAX_CONTRASTS) break;
    const key = cellsKey(contrast);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(contrast);
  }
  return { ...spec, contrasts: dedupeNames(merged) };
}

/** How many of `list` addContrasts would take, were there no cap: not yet present, not repeated. */
export function newContrastCount(spec: DesignSpec, list: DesignContrast[]): number {
  const seen = new Set(spec.contrasts.map(cellsKey));
  let count = 0;
  for (const contrast of list) {
    const key = cellsKey(contrast);
    if (seen.has(key)) continue;
    seen.add(key);
    count += 1;
  }
  return count;
}

/**
 * Gives the contrast at `index` the name the user typed, cleaned to the backend pattern. Nothing
 * usable typed (blank) keeps the old name. A name another contrast already carries gets `-2`,
 * `-3`... so the pair stays unique without the other contrast changing.
 */
export function renameContrast(spec: DesignSpec, index: number, typed: string): DesignSpec {
  const current = spec.contrasts[index];
  const trimmed = typed.trim();
  if (!current || trimmed === '') return spec;

  const others = new Set(spec.contrasts.filter((_, i) => i !== index).map((c) => c.name));
  const base = fitName(startAtAlphanumeric(sanitizeValue(trimmed)));
  let name = base;
  for (let n = 2; others.has(name); n += 1) {
    const suffix = `-${n}`;
    name = `${base.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`;
  }
  if (name === current.name) return spec;
  return {
    ...spec,
    contrasts: spec.contrasts.map((c, i) => (i === index ? { ...c, name } : c)),
  };
}
