import { contrastOf, contrastSentence, modelFormulaOf, modelOf } from '@/lib/contrastMeta';
import { DatasetStatus, DatasetType, type ContrastMeta, type Dataset, type DesignSpec } from '@/types';

const META: ContrastMeta = {
  kind: 'pairwise',
  test: { treatment: 'expo', time: 'T6' },
  reference: { treatment: 'ctrl', time: 'T6' },
  label: 'expo vs ctrl at T6',
  test_label: 'expo · T6',
  reference_label: 'ctrl · T6',
  test_samples: ['S1', 'S2', 'S3'],
  reference_samples: ['S4', 'S5', 'S6'],
  n_test: 3,
  n_ref: 3,
  adjusted_for: ['donor'],
};

function dataset(metadata: Record<string, unknown> | undefined): Dataset {
  return {
    id: 'd1',
    project_id: 'p1',
    name: 'deg',
    type: DatasetType.DEG,
    status: DatasetStatus.READY,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    dataset_metadata: metadata,
  };
}

describe('contrastOf', () => {
  it('returns the contrast metadata of a DEG dataset', () => {
    expect(contrastOf(dataset({ contrast: META }))).toEqual(META);
  });

  it('returns null when there is no dataset, no metadata or no contrast (an old analysis)', () => {
    expect(contrastOf(undefined)).toBeNull();
    expect(contrastOf(dataset(undefined))).toBeNull();
    expect(contrastOf(dataset({}))).toBeNull();
    expect(contrastOf(dataset({ contrast: null }))).toBeNull();
    expect(contrastOf(dataset({ contrast: 'expo vs ctrl' }))).toBeNull();
    expect(contrastOf(dataset({ contrast: ['expo'] }))).toBeNull();
  });

  it.each([
    ['test_samples missing', { test_samples: undefined }],
    ['reference_samples missing', { reference_samples: undefined }],
    ['test_samples not an array', { test_samples: 'S1,S2' }],
    ['reference_samples holding a number', { reference_samples: ['S4', 5] }],
    ['test_label missing', { test_label: undefined }],
    ['reference_label not a string', { reference_label: 6 }],
  ])('returns null when %s', (_case, patch) => {
    expect(contrastOf(dataset({ contrast: { ...META, ...patch } }))).toBeNull();
  });

  it('survives optional keys that are missing or ill-typed', () => {
    const meta = contrastOf(
      dataset({
        contrast: {
          test_label: 'expo',
          reference_label: 'ctrl',
          test_samples: ['S1'],
          reference_samples: ['S2'],
          test: 'treatment=expo',
          reference: null,
          label: 7,
          adjusted_for: 'donor',
        },
      }),
    );
    expect(meta).not.toBeNull();
    expect(meta).toMatchObject({
      kind: 'pairwise',
      test: {},
      reference: {},
      label: 'expo vs ctrl',
      n_test: 1,
      n_ref: 1,
    });
    expect(meta?.adjusted_for).toBeUndefined();
  });
});

describe('contrastSentence', () => {
  /** The stored metadata has its keys in jsonb order (by length, then bytes), not declared order:
   *  `time` before `treatment`. Built here by inserting them out of declared order. */
  const stored = (record: Record<string, string>) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.length - b.length));

  it('splits the factor that differs from the ones the two sides share', () => {
    expect(contrastSentence(META)).toEqual({
      left: 'expo',
      right: 'ctrl',
      stratum: 'T6',
      adjusted: 'adjusted for donor',
    });
  });

  it('joins several differing factors in the declared order and leaves no stratum', () => {
    const meta = {
      ...META,
      test: stored({ treatment: 'expo', time: 'T6' }),
      reference: stored({ treatment: 'ctrl', time: 'T0' }),
      adjusted_for: undefined,
    };
    expect(Object.keys(meta.test)).toEqual(['time', 'treatment']);
    expect(contrastSentence(meta, ['treatment', 'time'])).toEqual({
      left: 'expo · T6',
      right: 'ctrl · T0',
      stratum: null,
      adjusted: null,
    });
  });

  it('follows the order it is given, whichever it is', () => {
    const meta = {
      ...META,
      test: { treatment: 'expo', time: 'T6' },
      reference: { treatment: 'ctrl', time: 'T0' },
    };
    expect(contrastSentence(meta, ['time', 'treatment'])).toMatchObject({
      left: 'T6 · expo',
      right: 'T0 · ctrl',
    });
    expect(contrastSentence(meta, ['treatment', 'time'])).toMatchObject({
      left: 'expo · T6',
      right: 'ctrl · T0',
    });
  });

  it('orders the shared values by the declared order too', () => {
    const meta = {
      ...META,
      test: stored({ treatment: 'expo', time: 'T6', site: 'A' }),
      reference: stored({ treatment: 'ctrl', time: 'T6', site: 'A' }),
      adjusted_for: ['donor', 'batch'],
    };
    expect(contrastSentence(meta, ['treatment', 'time', 'site'])).toEqual({
      left: 'expo',
      right: 'ctrl',
      stratum: 'T6 · A',
      adjusted: 'adjusted for donor, batch',
    });
    expect(contrastSentence(meta, ['site', 'treatment', 'time']).stratum).toBe('A · T6');
  });

  it('puts the factors the order does not name last, alphabetically', () => {
    const meta = {
      ...META,
      test: { zone: 'N', treatment: 'expo', batchgroup: 'B2', time: 'T6' },
      reference: { zone: 'S', treatment: 'ctrl', batchgroup: 'B1', time: 'T0' },
    };
    // `treatment` is named; `batchgroup`, `time`, `zone` are not, so they follow in that order.
    expect(contrastSentence(meta, ['treatment', 'rin'])).toMatchObject({
      left: 'expo · B2 · T6 · N',
      right: 'ctrl · B1 · T0 · S',
    });
  });

  it('is alphabetical, whatever the stored key order, without an order', () => {
    const test = { treatment: 'expo', time: 'T6' };
    const reference = { treatment: 'ctrl', time: 'T0' };
    const inserted = contrastSentence({ ...META, test, reference });
    const reversed = contrastSentence({
      ...META,
      test: { time: 'T6', treatment: 'expo' },
      reference: { time: 'T0', treatment: 'ctrl' },
    });
    const jsonb = contrastSentence({ ...META, test: stored(test), reference: stored(reference) });
    expect(inserted).toEqual({ left: 'T6 · expo', right: 'T0 · ctrl', stratum: null, adjusted: 'adjusted for donor' });
    expect(reversed).toEqual(inserted);
    expect(jsonb).toEqual(inserted);
  });

  it('gives no adjustment when the list is empty', () => {
    expect(contrastSentence({ ...META, adjusted_for: [] }).adjusted).toBeNull();
  });

  it('falls back to the side labels when the factors cannot tell the sides apart', () => {
    expect(
      contrastSentence({
        ...META,
        test: {},
        reference: {},
        test_label: 'expo',
        reference_label: 'ctrl',
      }),
    ).toEqual({ left: 'expo', right: 'ctrl', stratum: null, adjusted: 'adjusted for donor' });
  });
});

const SPEC: DesignSpec = {
  version: 1,
  factors: [
    { column: 'treatment', role: 'studied', reference: 'ctrl' },
    { column: 'time', role: 'studied', reference: 'T0' },
    { column: 'donor', role: 'pairing' },
    { column: 'rin', role: 'covariate', type: 'numeric' },
  ],
  contrasts: [],
};

describe('modelFormulaOf', () => {
  it('writes the adjustments in factor order, then the studied factors crossed', () => {
    expect(modelFormulaOf(SPEC)).toBe('~ donor + rin + treatment × time');
  });

  it('follows the order of the factors, not the roles', () => {
    const spec: DesignSpec = {
      ...SPEC,
      factors: [
        { column: 'rin', role: 'covariate', type: 'numeric' },
        { column: 'time', role: 'studied', reference: 'T0' },
        { column: 'donor', role: 'pairing' },
        { column: 'treatment', role: 'studied', reference: 'ctrl' },
      ],
    };
    expect(modelFormulaOf(spec)).toBe('~ rin + donor + time × treatment');
  });

  it('has no adjusted part when nothing is adjusted for', () => {
    const spec: DesignSpec = { ...SPEC, factors: SPEC.factors.slice(0, 2) };
    expect(modelFormulaOf(spec)).toBe('~ treatment × time');
  });

  it('writes a single studied factor on its own', () => {
    const spec: DesignSpec = { ...SPEC, factors: [SPEC.factors[0], SPEC.factors[2]] };
    expect(modelFormulaOf(spec)).toBe('~ donor + treatment');
  });

  it('has no formula without a studied factor', () => {
    expect(modelFormulaOf({ ...SPEC, factors: [SPEC.factors[2]] })).toBeNull();
    expect(modelFormulaOf({ ...SPEC, factors: [] })).toBeNull();
  });
});

describe('modelOf', () => {
  const deg = (metadata: Record<string, unknown> | undefined): Dataset => dataset(metadata);

  it('reads the formula and the residual degrees of freedom the run recorded', () => {
    const model = modelOf(SPEC, [deg({ design_used: '~ donor + treatment × time', residual_df: 11 })]);
    expect(model).toEqual({ formula: '~ donor + treatment × time', residualDf: 11 });
  });

  it('takes the first dataset that recorded a formula, with its own residual df', () => {
    const model = modelOf(SPEC, [
      deg(undefined),
      deg({ design_used: '~ a + b', residual_df: 4 }),
      deg({ design_used: '~ c', residual_df: 9 }),
    ]);
    expect(model).toEqual({ formula: '~ a + b', residualDf: 4 });
  });

  it('keeps the recorded formula without a residual df the run did not record', () => {
    expect(modelOf(SPEC, [deg({ design_used: '~ donor + treatment × time' })])).toEqual({
      formula: '~ donor + treatment × time',
      residualDf: null,
    });
    expect(modelOf(SPEC, [deg({ design_used: '~ x', residual_df: 'many' })])).toEqual({
      formula: '~ x',
      residualDf: null,
    });
  });

  it('builds the formula from the design when no dataset recorded one, and says no residual df', () => {
    const expected = { formula: '~ donor + rin + treatment × time', residualDf: null };
    expect(modelOf(SPEC, [])).toEqual(expected);
    expect(modelOf(SPEC, undefined)).toEqual(expected);
    expect(modelOf(SPEC, [deg({ comparison_name: 'a_vs_b' }), deg({ design_used: '' })])).toEqual(expected);
    expect(modelOf(SPEC, [deg({ design_used: 12 })])).toEqual(expected);
  });

  it('has nothing to say for a design with no studied factor and no recorded formula', () => {
    expect(modelOf({ ...SPEC, factors: [] }, [])).toBeNull();
  });
});
