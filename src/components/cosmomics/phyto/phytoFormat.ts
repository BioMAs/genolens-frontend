/**
 * Colours and number formatting of the Phyto & positioning tab. Formatting only: every
 * value comes from the backend as is.
 */

export const CLASS_NATURAL = 'OmicSkin natural active';
export const CLASS_STIMULUS = 'Biological stimulus';
export const CLASS_DRUG = 'Drug / synthetic compound';

export const CLASS_COLORS: Record<string, string> = {
  [CLASS_NATURAL]: '#2E6F6B',
  [CLASS_STIMULUS]: '#C2410C',
  [CLASS_DRUG]: '#7C8CA3',
};

/** Legend order of the classes. */
export const CLASS_ORDER = [CLASS_NATURAL, CLASS_STIMULUS, CLASS_DRUG];

/** A class the palette does not know keeps a neutral ink. */
export const UNKNOWN_CLASS_COLOR = '#5B6470';
export const NOT_SIGNIFICANT_COLOR = '#D5DCE3';
export const QUADRANT_FILL = '#EAF3F2';
/**
 * Figure B is a figure, not chrome: the numbered discs of the nearest references are white
 * with a class-coloured border and dark numbers in both themes, like the static SVG figure.
 */
export const DISC_FILL = '#FFFFFF';
export const FIGURE_INK = '#111111';
export const FLAG_BG = '#FFF5F4';
export const FLAG_BORDER = '#F2B8B5';

export const Q_THRESHOLD = 0.05;
/** q is clipped there before −log10, so a q of 0 stays on the plot. */
export const Q_FLOOR = 1e-30;

export function classColor(cls: string): string {
  return CLASS_COLORS[cls] ?? UNKNOWN_CLASS_COLOR;
}

/** Plot coordinate of a q value: −log10(max(q, 1e-30)). */
export function negLog10Q(q: number): number {
  return -Math.log10(Math.max(q, Q_FLOOR));
}

/** Two significant digits: 0.3456 → "0.35", −12.34 → "−12". */
export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const text = String(Number(value.toPrecision(2)));
  return text.replace(/^-/, '−');
}

/** A q value: 3.2e-16 → "3e-16", 0.0123 → "0.012". */
export function formatQ(q: number | null | undefined): string {
  if (q === null || q === undefined || !Number.isFinite(q)) return '—';
  if (q === 0) return '0';
  if (q < 1e-3) return q.toExponential(0);
  return String(Number(q.toPrecision(2)));
}

/** A log2 fold change with its sign and one decimal: "+1.3", "−0.4". */
export function formatLog2FC(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const fixed = Math.abs(value).toFixed(1);
  if (Number(fixed) === 0) return '0.0';
  return `${value > 0 ? '+' : '−'}${fixed}`;
}

/** "2026-11-30T09:00:00Z" → "30 Nov 2026". */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const DOI_RE = /^10\.\d{4,9}\/\S+$/i;

/** The DOI in a reference, if it looks like one ("doi:" and doi.org prefixes are tolerated). */
export function asDoi(ref: string): string | null {
  const bare = ref
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');
  return DOI_RE.test(bare) ? bare : null;
}

/** The ' ; '-separated references of a row. */
export function splitRefs(refs: string | null | undefined): string[] {
  if (!refs) return [];
  return refs
    .split(';')
    .map((r) => r.trim())
    .filter(Boolean);
}

/** Driving genes for a hover: the first `n`, then "+N more" against the true count. */
export function genesPreview(genes: string[], total: number, n = 12): string {
  if (!genes.length) return '—';
  const shown = genes.slice(0, n).join(', ');
  const rest = Math.max(total, genes.length) - Math.min(n, genes.length);
  return rest > 0 ? `${shown} +${rest} more` : shown;
}
