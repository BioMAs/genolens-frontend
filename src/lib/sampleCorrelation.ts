/**
 * The sample-to-sample correlation of an expression matrix, as SciLicium's pipeline computes it
 * (`plot_sample_heatmap.R`): Spearman between samples over every gene of the VST
 * (`cor(vst, method = "spearman")`), the samples then ordered by pheatmap's default clustering —
 * complete linkage on the euclidean distances between the rows of the correlation matrix.
 *
 * Pure, so the arithmetic can be tested against values worked out by hand.
 */

/** Columns of a `/query` row that name the gene rather than measure it. */
const ID_COLUMNS = new Set(['gene_id', 'gene_name', 'gene_symbol', 'symbol', 'Unnamed: 0', 'index']);

/**
 * Ranks from 1 to n, ties sharing the mean of the ranks they span: `rank()` in R, which is what
 * `cor(method = "spearman")` ranks with.
 */
export function averageRanks(values: number[]): number[] {
  const order = values.map((_, index) => index).sort((a, b) => values[a] - values[b]);
  const ranks = new Array<number>(values.length);
  let start = 0;
  while (start < order.length) {
    let end = start;
    while (end + 1 < order.length && values[order[end + 1]] === values[order[start]]) end += 1;
    // Positions start..end hold equal values: each gets the mean of ranks start+1..end+1.
    const shared = (start + end) / 2 + 1;
    for (let k = start; k <= end; k += 1) ranks[order[k]] = shared;
    start = end + 1;
  }
  return ranks;
}

/** Pearson between two vectors of one length; `NaN` when either does not vary. */
export function pearson(a: number[], b: number[]): number {
  const n = a.length;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i += 1) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;
  let cross = 0;
  let squaresA = 0;
  let squaresB = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cross += da * db;
    squaresA += da * da;
    squaresB += db * db;
  }
  return squaresA === 0 || squaresB === 0 ? Number.NaN : cross / Math.sqrt(squaresA * squaresB);
}

/**
 * Spearman between every pair of samples. `columns[i]` holds the values of sample `i`, one per
 * gene, every column in the same gene order. The diagonal is 1.
 */
export function spearmanMatrix(columns: number[][]): number[][] {
  const ranks = columns.map(averageRanks);
  const matrix = columns.map(() => new Array<number>(columns.length).fill(1));
  for (let i = 0; i < ranks.length; i += 1) {
    for (let j = i + 1; j < ranks.length; j += 1) {
      const rho = pearson(ranks[i], ranks[j]);
      matrix[i][j] = rho;
      matrix[j][i] = rho;
    }
  }
  return matrix;
}

function euclidean(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = (Number.isFinite(a[i]) ? a[i] : 0) - (Number.isFinite(b[i]) ? b[i] : 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

interface Cluster {
  /** The rows of the cluster, in the order the dendrogram lays them out. */
  leaves: number[];
  /** Singletons first, then clusters by the step they were formed at: R's `hclust` convention. */
  rank: number;
}

/**
 * The order of the rows of `matrix` at the leaves of a complete-linkage clustering of those rows
 * on euclidean distances (`hclust(dist(m), "complete")`, what pheatmap draws by default).
 *
 * A merge lays its two sides out as `hclust` does: a singleton before a cluster, two singletons
 * by their index, two clusters in the order they were formed. Equal distances go to the first
 * pair met. Cubic in the number of rows, which is the number of samples here.
 */
export function completeLinkageOrder(matrix: number[][]): number[] {
  const n = matrix.length;
  if (n <= 2) return matrix.map((_, index) => index);

  const distance = matrix.map((row) => matrix.map((other) => euclidean(row, other)));
  let clusters: Cluster[] = matrix.map((_, index) => ({ leaves: [index], rank: index - n }));
  let step = 0;

  while (clusters.length > 1) {
    let best = { a: 0, b: 1, d: Number.POSITIVE_INFINITY };
    for (let a = 0; a < clusters.length; a += 1) {
      for (let b = a + 1; b < clusters.length; b += 1) {
        let d = 0;
        for (const i of clusters[a].leaves) {
          for (const j of clusters[b].leaves) d = Math.max(d, distance[i][j]);
        }
        if (d < best.d) best = { a, b, d };
      }
    }
    const [first, second] = [clusters[best.a], clusters[best.b]].sort((x, y) => x.rank - y.rank);
    const merged: Cluster = { leaves: [...first.leaves, ...second.leaves], rank: step };
    step += 1;
    clusters = clusters.filter((_, index) => index !== best.a && index !== best.b);
    clusters.push(merged);
  }
  return clusters[0].leaves;
}

export interface ExpressionColumns {
  samples: string[];
  /** One array per sample, one value per gene kept, in the order of the rows. */
  values: number[][];
  /** Rows dropped because a sample had no number in them. */
  dropped: number;
}

/**
 * The expression values of `/query` rows, sample by sample. A sample is a column that is not an
 * identifier and holds a number in the first row (`columns` gives their order; without it, the
 * keys of that row do); a gene missing a value in any sample is left out, as
 * `cor(use = "complete.obs")` would (the VST has none).
 */
export function expressionColumns(rows: Record<string, unknown>[], columns: string[]): ExpressionColumns {
  const first = rows[0] ?? {};
  const names = columns.length > 0 ? columns : Object.keys(first);
  const samples = names.filter((column) => !ID_COLUMNS.has(column) && typeof first[column] === 'number');
  const values: number[][] = samples.map(() => []);
  let dropped = 0;
  for (const row of rows) {
    const cells = samples.map((sample) => row[sample]);
    if (!cells.every((cell) => typeof cell === 'number' && Number.isFinite(cell))) {
      dropped += 1;
      continue;
    }
    cells.forEach((cell, index) => values[index].push(cell as number));
  }
  return { samples, values, dropped };
}

export interface SampleCorrelation {
  /** The samples, in the order of the clustering. */
  samples: string[];
  /** Spearman between samples, rows and columns in the order of `samples`. */
  matrix: number[][];
  /** The genes the correlation was computed over. */
  genes: number;
}

/** The correlation of `/query` rows, laid out in the order of its clustering. */
export function sampleCorrelationOf(rows: Record<string, unknown>[], columns: string[]): SampleCorrelation {
  const { samples, values } = expressionColumns(rows, columns);
  const matrix = spearmanMatrix(values);
  const order = completeLinkageOrder(matrix);
  return {
    samples: order.map((index) => samples[index]),
    matrix: order.map((i) => order.map((j) => matrix[i][j])),
    genes: values[0]?.length ?? 0,
  };
}
