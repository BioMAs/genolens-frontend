/**
 * The samples of one comparison, and their conditions.
 *
 * A comparison used to be read from its name (`A_vs_B`, matched against the sheet's condition
 * column). That is wrong for a multi-factor contrast such as `expo_vs_ctrl_at_T6`, so every new DEG
 * dataset now carries `dataset_metadata.contrast` with the two sample lists and the two labels.
 * The metadata comes first; the name stays the fallback for the old analyses and for a metadata
 * that does not match the sheet.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import api from '@/utils/api';
import { selectComparisonSamples, useComparisonSamples } from '@/hooks/useComparisonSamples';
import { DatasetStatus, DatasetType, type ContrastMeta, type Dataset } from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

const contrast = (overrides: Partial<ContrastMeta> = {}): ContrastMeta => ({
  kind: 'pairwise',
  test: { treatment: 'expo', time: 'T6' },
  reference: { treatment: 'ctrl', time: 'T6' },
  label: 'expo vs ctrl at T6',
  test_label: 'expo',
  reference_label: 'ctrl',
  test_samples: ['A1', 'A2'],
  reference_samples: ['B1', 'B2'],
  n_test: 2,
  n_ref: 2,
  ...overrides,
});

describe('selectComparisonSamples — from the contrast metadata', () => {
  it('uses contrast sample lists', () => {
    // Nothing in the sheet reads `expo` or `ctrl`: only the metadata can place these samples.
    const sheet = { A1: 'x', A2: 'x', B1: 'y', B2: 'y', C1: 'z' };

    expect(selectComparisonSamples(sheet, 'expo_vs_ctrl_at_T6', contrast())).toEqual({
      sampleIds: ['A1', 'A2', 'B1', 'B2'],
      conditionMap: { A1: 'expo', A2: 'expo', B1: 'ctrl', B2: 'ctrl' },
      conditions: { left: 'expo', right: 'ctrl' },
    });
  });

  it('does not need the sheet (it works while the condition map is still loading)', () => {
    expect(selectComparisonSamples(undefined, 'expo_vs_ctrl_at_T6', contrast())).toEqual({
      sampleIds: ['A1', 'A2', 'B1', 'B2'],
      conditionMap: { A1: 'expo', A2: 'expo', B1: 'ctrl', B2: 'ctrl' },
      conditions: { left: 'expo', right: 'ctrl' },
    });
  });

  it('metadata wins over an ambiguous name', () => {
    // `_vs_` twice: the name alone splits into three parts and falls to the loose match.
    const sheet = { S1: 'expo', S2: 'ctrl_at_T6', S3: 'x', S4: 'x' };
    const meta = contrast({
      test_label: 'expo · x',
      reference_label: 'ctrl · x',
      test_samples: ['S1'],
      reference_samples: ['S2'],
    });

    expect(selectComparisonSamples(sheet, 'expo_vs_ctrl_at_T6_vs_x', meta)).toEqual({
      sampleIds: ['S1', 'S2'],
      conditionMap: { S1: 'expo · x', S2: 'ctrl · x' },
      conditions: { left: 'expo · x', right: 'ctrl · x' },
    });
  });

  it('metadata wins over a name that splits in two but is not the contrast', () => {
    // `expo_vs_ctrl_at_T6` splits into "expo" and "ctrl_at_T6": the second matches no sample.
    const sheet = { A1: 'expo', A2: 'expo', B1: 'ctrl', B2: 'ctrl' };

    const { conditions, sampleIds } = selectComparisonSamples(
      sheet,
      'expo_vs_ctrl_at_T6',
      contrast()
    );
    expect(conditions).toEqual({ left: 'expo', right: 'ctrl' });
    expect(sampleIds).toEqual(['A1', 'A2', 'B1', 'B2']);
  });

  it('gives a single-factor comparison the groups its name gave', () => {
    // `contrast` is written on every new analysis, single-factor ones included.
    const sheet = { s1: 'KO', s2: 'KO', s3: 'WT', s4: 'WT', s5: 'Other' };
    const meta = contrast({
      test: { condition: 'KO' },
      reference: { condition: 'WT' },
      label: 'KO vs WT',
      test_label: 'KO',
      reference_label: 'WT',
      test_samples: ['s1', 's2'],
      reference_samples: ['s3', 's4'],
    });

    const fromName = selectComparisonSamples(sheet, 'KO_vs_WT');
    const fromMeta = selectComparisonSamples(sheet, 'KO_vs_WT', meta);

    expect([...fromMeta.sampleIds].sort()).toEqual([...fromName.sampleIds].sort());
    expect(fromMeta.conditionMap).toEqual(fromName.conditionMap);
    expect(fromMeta.conditions).toEqual(fromName.conditions);
  });

  it('keeps the contrast when the sheet knows only some of its samples', () => {
    const sheet = { A1: 'x', B1: 'y' };
    expect(selectComparisonSamples(sheet, 'whatever', contrast()).sampleIds).toEqual([
      'A1',
      'A2',
      'B1',
      'B2',
    ]);
  });

  it('keeps the contrast when the sheet has no condition column (an empty map)', () => {
    // A multi-factor sheet names its factors, not a `condition`: the map comes back empty.
    expect(selectComparisonSamples({}, 'expo_vs_ctrl_at_T6', contrast()).conditions).toEqual({
      left: 'expo',
      right: 'ctrl',
    });
  });
});

describe('selectComparisonSamples — falling back to the name', () => {
  const sheet = { s1: 'KO', s2: 'KO', s3: 'WT', s4: 'Other' };

  it('falls back to the name without contrast', () => {
    expect(selectComparisonSamples(sheet, 'KO_vs_WT')).toEqual({
      sampleIds: ['s1', 's2', 's3'],
      conditionMap: { s1: 'KO', s2: 'KO', s3: 'WT' },
      conditions: { left: 'KO', right: 'WT' },
    });
    // A `null` contrast (the old analyses) is the same as none.
    expect(selectComparisonSamples(sheet, 'KO_vs_WT', null)).toEqual(
      selectComparisonSamples(sheet, 'KO_vs_WT')
    );
  });

  it('decodes the comparison name, as before', () => {
    const spaced = { s1: 'UVB 24 h', s2: 'UVB/2' };
    expect(selectComparisonSamples(spaced, encodeURIComponent('UVB 24 h_vs_UVB/2')).conditions).toEqual({
      left: 'UVB 24 h',
      right: 'UVB/2',
    });
  });

  it('matches loosely a name that does not split in two, and gives no conditions', () => {
    const result = selectComparisonSamples(sheet, 'KO_vs_WT_vs_Other');
    expect(result.sampleIds).toEqual(['s1', 's2', 's3', 's4']);
    expect(result.conditions).toBeNull();
  });

  it('is empty with neither a sheet nor a contrast', () => {
    expect(selectComparisonSamples(undefined, 'KO_vs_WT')).toEqual({
      sampleIds: [],
      conditionMap: {},
      conditions: null,
    });
  });

  it('falls back to the name when none of the contrast samples are in the sheet', () => {
    // A contrast computed on another sheet: its sample IDs mean nothing here.
    const stray = contrast({
      test_samples: ['Z1', 'Z2'],
      reference_samples: ['Z3'],
      test_label: 'KO',
      reference_label: 'WT',
    });

    expect(selectComparisonSamples(sheet, 'KO_vs_WT', stray)).toEqual(
      selectComparisonSamples(sheet, 'KO_vs_WT')
    );
  });

  it('falls back to the name when the contrast lists no sample at all', () => {
    const empty = contrast({ test_samples: [], reference_samples: [], n_test: 0, n_ref: 0 });

    expect(selectComparisonSamples(sheet, 'KO_vs_WT', empty)).toEqual(
      selectComparisonSamples(sheet, 'KO_vs_WT')
    );
    expect(selectComparisonSamples(undefined, 'KO_vs_WT', empty).sampleIds).toEqual([]);
  });

  it('does not take a name of Object.prototype for a known sample', () => {
    const odd = contrast({ test_samples: ['constructor'], reference_samples: ['toString'] });

    expect(selectComparisonSamples(sheet, 'KO_vs_WT', odd)).toEqual(
      selectComparisonSamples(sheet, 'KO_vs_WT')
    );
  });
});

describe('useComparisonSamples', () => {
  const sheetDataset = {
    id: 'samples-1',
    project_id: 'p1',
    name: 'samples',
    type: DatasetType.METADATA_SAMPLE,
    status: DatasetStatus.READY,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  } as Dataset;

  const rows = [
    { sample_id: 'A1', condition: 'x' },
    { sample_id: 'A2', condition: 'x' },
    { sample_id: 'B1', condition: 'y' },
    { sample_id: 'B2', condition: 'y' },
  ];

  function render(comparisonName: string, meta?: ContrastMeta | null) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    return renderHook(() => useComparisonSamples([sheetDataset], comparisonName, meta), { wrapper });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.post.mockResolvedValue({ data: { data: rows } });
  });

  it('passes the contrast through to the selection', async () => {
    const { result } = render('expo_vs_ctrl_at_T6', contrast());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      sampleIds: ['A1', 'A2', 'B1', 'B2'],
      conditionMap: { A1: 'expo', A2: 'expo', B1: 'ctrl', B2: 'ctrl' },
      conditions: { left: 'expo', right: 'ctrl' },
    });
  });

  it('reads the name when it is given no contrast', async () => {
    const { result } = render('x_vs_y');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data.conditions).toEqual({ left: 'x', right: 'y' });
    expect(result.current.data.sampleIds).toEqual(['A1', 'A2', 'B1', 'B2']);
  });
});
