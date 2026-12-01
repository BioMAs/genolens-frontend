import { contrastOf, contrastSentence } from '@/lib/contrastMeta';
import { DatasetStatus, DatasetType, type ContrastMeta, type Dataset } from '@/types';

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
  it('splits the factor that differs from the ones the two sides share', () => {
    expect(contrastSentence(META)).toEqual({
      left: 'expo',
      right: 'ctrl',
      stratum: 'T6',
      adjusted: 'adjusted for donor',
    });
  });

  it('joins several differing factors and leaves no stratum', () => {
    expect(
      contrastSentence({
        ...META,
        reference: { treatment: 'ctrl', time: 'T0' },
        adjusted_for: undefined,
      }),
    ).toEqual({ left: 'expo · T6', right: 'ctrl · T0', stratum: null, adjusted: null });
  });

  it('joins the shared values and the adjustment terms', () => {
    expect(
      contrastSentence({
        ...META,
        test: { treatment: 'expo', time: 'T6', site: 'A' },
        reference: { treatment: 'ctrl', time: 'T6', site: 'A' },
        adjusted_for: ['donor', 'batch'],
      }),
    ).toEqual({
      left: 'expo',
      right: 'ctrl',
      stratum: 'T6 · A',
      adjusted: 'adjusted for donor, batch',
    });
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
