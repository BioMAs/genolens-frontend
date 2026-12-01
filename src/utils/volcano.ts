/**
 * Volcano significance, derived on the client.
 *
 * `GET /datasets/{id}/volcano-plot/{comparison}` does **not** filter its point cloud by the
 * thresholds it is given. On the cached path (`datasets.py:2014-2044`) it walks the stored cloud
 * and returns every point, recomputing only the `is_significant` flag. On the cold Parquet path
 * (`:2124-2136`) it always keeps every significant point and merely downsamples the
 * non-significant ones to fill `max_points`.
 *
 * Two consequences the Explorer screen is built on:
 *
 * 1. **A threshold change needs no refetch.** Fetch the cloud once at the ingestion defaults and
 *    recompute significance here. That is why `useVolcanoPoints` keeps thresholds out of its
 *    React Query key.
 * 2. **This is sound on both paths only because thresholds can only tighten.** `deg_genes` is
 *    populated at ingestion with `DEG_PADJ_THRESHOLD = 0.05` / `DEG_LOGFC_THRESHOLD = 0.58`
 *    (`data_processor.py:26-27`), so the UI clamps to those bounds. Tightening only ever narrows
 *    a set already present in the cloud; loosening would ask for points the cold path may have
 *    downsampled away, and rows the table could never have.
 *
 * The comparisons below must stay **byte-identical** to the server's, or the synthesis strip will
 * contradict the plot at the boundary: the server uses `padj < threshold` and
 * `abs(logFC) > threshold`, both strict.
 *
 * **The counts start from the analysis's own rule** (`analysisThresholdsOf`, `countingRule`): the
 * R pipeline labels a gene UP/DOWN in `contrast:` when `padj < fdr` and `|log2FC| >= min_log2fc`
 * — inclusive on the fold change, and at the analysis's thresholds, not the page's 0.05 / 0.58.
 * At the default page thresholds the up/down counts are those labels; tightened page thresholds
 * narrow them further. That rule is held inside the ingestion bounds too, so the cloud still
 * holds every gene it can count.
 */

import type { Dataset, SelfServiceAnalysis } from '@/types';

/** Adjusted p-value ceiling applied when DEG rows were ingested (`data_processor.py:27`). */
export const INGESTION_PADJ_MAX = 0.05;

/** Absolute log2 fold-change floor applied when DEG rows were ingested (`data_processor.py:26`). */
export const INGESTION_LOGFC_MIN = 0.58;

/**
 * Value the backend substitutes when a dataset has no recognisable gene column
 * (`datasets.py:2030` and `:2147`). It is a sentinel, not a gene — never select on it.
 */
export const UNKNOWN_GENE = 'Unknown';

/** One point as the volcano endpoint returns it. `x` is log2FC, `y` is -log10(padj). */
export interface VolcanoPoint {
  gene: string;
  x: number;
  y: number;
  padj: number;
  /** Server's verdict at the thresholds it was called with — recomputed here instead. */
  is_significant: boolean;
}

/** The page-wide thresholds. `logfc` is compared against `|x|`. */
export interface VolcanoThresholds {
  padj: number;
  logfc: number;
}

export const DEFAULT_THRESHOLDS: VolcanoThresholds = {
  padj: INGESTION_PADJ_MAX,
  logfc: INGESTION_LOGFC_MIN,
};

/**
 * Confine thresholds to what the data can honour, and reject nonsense.
 *
 * The bounds are the ingestion thresholds: a looser value would show a volcano the DEG table
 * cannot follow. A non-finite input falls back to the default rather than poisoning every
 * downstream comparison with `NaN`.
 */
export function clampThresholds(input: Partial<VolcanoThresholds>): VolcanoThresholds {
  const padj = Number.isFinite(input.padj) ? (input.padj as number) : DEFAULT_THRESHOLDS.padj;
  const logfc = Number.isFinite(input.logfc) ? (input.logfc as number) : DEFAULT_THRESHOLDS.logfc;
  return {
    // upper bound: cannot be looser than ingestion. lower bound: keep it a usable p-value.
    padj: Math.min(Math.max(padj, Number.MIN_VALUE), INGESTION_PADJ_MAX),
    logfc: Math.max(logfc, INGESTION_LOGFC_MIN),
  };
}

/** True when the thresholds sit exactly on the ingestion bounds — nothing has been tightened. */
export function isDefaultThresholds(t: VolcanoThresholds): boolean {
  return t.padj === DEFAULT_THRESHOLDS.padj && t.logfc === DEFAULT_THRESHOLDS.logfc;
}

/**
 * Significance of one point, using the server's exact operators.
 *
 * A point with a non-finite `padj` or `x` is never significant, mirroring the server's
 * `notna()` filter (`datasets.py:2117`).
 */
export function isSignificant(point: VolcanoPoint, t: VolcanoThresholds): boolean {
  return passes(point, { ...t, inclusive: false });
}

/**
 * The thresholds an analysis called its DEGs with: `padj < padj` and `|log2FC| >= logfc`, the
 * rule its `contrast:` UP/DOWN labels follow.
 */
export interface AnalysisThresholds {
  padj: number;
  logfc: number;
}

/** The R pipeline's `--fdr` default, which the worker also sends when the params carry none. */
const PIPELINE_FDR = 0.05;

function finiteNumber(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

/**
 * The analysis's own thresholds, for a DEG dataset: `min_log2fc` from its metadata (the analysis
 * writes it there), `fdr` from the analysis's params — the pipeline's 0.05 until the analysis is
 * read, or when it is gone. `null` for a dataset that records no `min_log2fc` (an imported
 * table): its counts keep the page thresholds.
 *
 * Held inside the ingestion bounds: the cloud only promises every gene at padj < 0.05 and
 * |log2FC| > 0.58, so a looser analysis is counted at those bounds rather than undercounted.
 */
export function analysisThresholdsOf(
  degDataset: Dataset | undefined,
  analysis: SelfServiceAnalysis | undefined
): AnalysisThresholds | null {
  const logfc = finiteNumber(degDataset?.dataset_metadata?.min_log2fc);
  if (logfc === undefined) return null;
  const padj = finiteNumber(analysis?.params?.fdr) ?? PIPELINE_FDR;
  return {
    padj: Math.min(Math.max(padj, Number.MIN_VALUE), INGESTION_PADJ_MAX),
    logfc: Math.max(logfc, INGESTION_LOGFC_MIN),
  };
}

/** What a count applies: `padj < padj`, and `|log2FC| >= logfc` if `inclusive`, else `> logfc`. */
export interface CountingRule {
  padj: number;
  logfc: number;
  inclusive: boolean;
}

/**
 * The rule the counts follow. Without the analysis's thresholds, the page's, as before. At the
 * default page thresholds, the analysis's own — the R labels. Tightened page thresholds narrow
 * the analysis's list, never widen it: the smaller padj, and the higher log2FC floor (strict on a
 * tie, the narrower of the two).
 */
export function countingRule(
  t: VolcanoThresholds,
  own?: AnalysisThresholds | null
): CountingRule {
  if (!own) return { padj: t.padj, logfc: t.logfc, inclusive: false };
  if (isDefaultThresholds(t)) return { padj: own.padj, logfc: own.logfc, inclusive: true };
  const padj = Math.min(t.padj, own.padj);
  return t.logfc >= own.logfc
    ? { padj, logfc: t.logfc, inclusive: false }
    : { padj, logfc: own.logfc, inclusive: true };
}

/**
 * The study's thresholds as the study pages print them: at their default every comparison is
 * counted at its analysis's own thresholds, so no single pair would be true.
 */
export function studyThresholdsText(t: VolcanoThresholds): string {
  return isDefaultThresholds(t) ? "each analysis's own" : ruleText({ ...t, inclusive: false });
}

/** `padj < 0.05, |log2FC| ≥ 0.585`: the rule as the captions print it. */
export function ruleText(rule: CountingRule): string {
  // log2(1.5) prints as 0.585; the page's own values (0.58, 1, 1.5…) print as they are.
  const logfc = Number(rule.logfc.toPrecision(3));
  return `padj < ${rule.padj}, |log2FC| ${rule.inclusive ? '≥' : '>'} ${logfc}`;
}

function passes(point: VolcanoPoint, rule: CountingRule): boolean {
  if (!Number.isFinite(point.padj) || !Number.isFinite(point.x)) return false;
  const lfc = Math.abs(point.x);
  return point.padj < rule.padj && (rule.inclusive ? lfc >= rule.logfc : lfc > rule.logfc);
}

export interface SignificanceSummary {
  /** Significant and over-expressed (`x > 0`). */
  up: number;
  /** Significant and under-expressed (`x < 0`). */
  down: number;
  /** Not significant at these thresholds. */
  ns: number;
  /** `up + down`. */
  significant: number;
  /** Points in the cloud — see the caveat on `total_genes` below. */
  total: number;
}

/**
 * Count up / down / not-significant across the cloud at the given thresholds.
 *
 * Prefer this over the response's `significant_genes`, and never surface its `total_genes` as
 * "genes tested": the two server paths disagree on what that field means — `len(points)` on the
 * cached path (`datasets.py:2039`, i.e. points returned) versus `len(df_valid)` on the cold path
 * (`:2159`, i.e. genes actually tested).
 *
 * A point sitting exactly on a page threshold counts as **not** significant, because both server
 * comparisons are strict. With the analysis's thresholds (`own`) the count follows `countingRule`,
 * where a point exactly on the analysis's log2FC floor counts, as R counts it.
 */
export function deriveSignificance(
  points: readonly VolcanoPoint[],
  thresholds: VolcanoThresholds,
  own?: AnalysisThresholds | null
): SignificanceSummary {
  const rule = countingRule(thresholds, own);
  let up = 0;
  let down = 0;
  let ns = 0;

  for (const point of points) {
    if (!passes(point, rule)) {
      ns += 1;
    } else if (point.x > 0) {
      up += 1;
    } else if (point.x < 0) {
      down += 1;
    } else {
      // |x| > logfc yet x === 0 is unreachable for any non-negative threshold; count it as
      // non-significant rather than silently dropping it from the totals.
      ns += 1;
    }
  }

  return { up, down, ns, significant: up + down, total: points.length };
}

/**
 * Genes of the significant points, in cloud order, skipping the `Unknown` sentinel.
 *
 * Keys are returned raw — normalise through `geneKeys` before matching them against DEG rows.
 */
export function significantGenes(
  points: readonly VolcanoPoint[],
  thresholds: VolcanoThresholds
): string[] {
  const out: string[] = [];
  for (const point of points) {
    if (point.gene && point.gene !== UNKNOWN_GENE && isSignificant(point, thresholds)) {
      out.push(point.gene);
    }
  }
  return out;
}
