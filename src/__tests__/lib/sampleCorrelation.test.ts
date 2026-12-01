/**
 * The sample correlation SciLicium's pipeline draws (`plot_sample_heatmap.R`): Spearman on the
 * VST, samples ordered by pheatmap's default clustering. Expected values are worked out by hand,
 * and agree with R: `cor(1:5, c(5, 6, 7, 8, 7), method = "spearman")` is 0.8207827, and
 * `hclust(dist(c(0, 10, 1, 11)), "complete")$order` is 1 3 2 4.
 */
import {
  averageRanks,
  completeLinkageOrder,
  expressionColumns,
  pearson,
  sampleCorrelationOf,
  spearmanMatrix,
} from '@/lib/sampleCorrelation';

describe('averageRanks', () => {
  it('ranks from 1, whatever the order of the values', () => {
    expect(averageRanks([30, 10, 20])).toEqual([3, 1, 2]);
  });

  it('gives tied values the mean of the ranks they span, as R does', () => {
    expect(averageRanks([5, 6, 7, 8, 7])).toEqual([1, 2, 3.5, 5, 3.5]);
    expect(averageRanks([2, 2, 2])).toEqual([2, 2, 2]);
  });
});

describe('pearson', () => {
  it('is 1 and -1 for perfectly aligned and opposed vectors', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1, 12);
  });

  it('is NaN when a vector does not vary', () => {
    expect(pearson([1, 2, 3], [4, 4, 4])).toBeNaN();
  });
});

describe('spearmanMatrix', () => {
  it('correlates the ranks of every pair of samples, symmetric, with 1 on the diagonal', () => {
    const matrix = spearmanMatrix([
      [1, 2, 3, 4, 5],
      [5, 6, 7, 8, 7],
      [50, 40, 30, 20, 10],
    ]);
    expect(matrix[0][1]).toBeCloseTo(0.8207827, 6);
    expect(matrix[1][0]).toBe(matrix[0][1]);
    expect(matrix[0][2]).toBeCloseTo(-1, 12);
    expect(matrix.map((row, i) => row[i])).toEqual([1, 1, 1]);
  });

  it('is unmoved by a monotone transform of a sample, unlike Pearson', () => {
    const [, rho] = spearmanMatrix([
      [1, 2, 3, 4],
      [1, 8, 27, 64],
    ])[0];
    expect(rho).toBeCloseTo(1, 12);
  });
});

describe('completeLinkageOrder', () => {
  it('lays the closest rows side by side, clusters in the order they formed', () => {
    expect(completeLinkageOrder([[0], [10], [1], [11]])).toEqual([0, 2, 1, 3]);
  });

  it('puts a singleton before the cluster it joins, as hclust does', () => {
    expect(completeLinkageOrder([[0], [1], [5]])).toEqual([2, 0, 1]);
  });

  it('leaves one or two rows as they are', () => {
    expect(completeLinkageOrder([[3]])).toEqual([0]);
    expect(completeLinkageOrder([[3], [1]])).toEqual([0, 1]);
  });
});

describe('expressionColumns', () => {
  const rows = [
    { gene_id: 'G1', A: 1, B: 2, note: 'x' },
    { gene_id: 'G2', A: null, B: 3, note: 'y' },
    { gene_id: 'G3', A: 3, B: 1, note: 'z' },
  ];

  it('keeps the numeric columns that are not identifiers, and drops a gene missing a value', () => {
    expect(expressionColumns(rows, ['gene_id', 'A', 'B', 'note'])).toEqual({
      samples: ['A', 'B'],
      values: [
        [1, 3],
        [2, 1],
      ],
      dropped: 1,
    });
  });

  it('reads the samples off the first row when the response lists no column', () => {
    expect(expressionColumns(rows, []).samples).toEqual(['A', 'B']);
  });
});

describe('sampleCorrelationOf', () => {
  it('lays the correlation out in the order of its clustering', () => {
    const result = sampleCorrelationOf(
      [
        { gene_id: 'G1', A: 1, B: 2, C: 4 },
        { gene_id: 'G2', A: 2, B: 3, C: 3 },
        { gene_id: 'G3', A: 3, B: 4, C: 2 },
        { gene_id: 'G4', A: 4, B: 5, C: 1 },
      ],
      ['gene_id', 'A', 'B', 'C']
    );
    // A and B rank their genes alike and merge first; C, a singleton, comes before them.
    expect(result.samples).toEqual(['C', 'A', 'B']);
    expect(result.genes).toBe(4);
    expect(result.matrix.map((row) => row.map((value) => Math.round(value)))).toEqual([
      [1, -1, -1],
      [-1, 1, 1],
      [-1, 1, 1],
    ]);
  });
});
