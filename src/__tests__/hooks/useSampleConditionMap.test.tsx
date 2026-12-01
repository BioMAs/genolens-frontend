/**
 * The `sample -> condition` map of an analysis.
 *
 * The sheet and the column come from the analysis: the sheet it ran on, and the column its
 * comparisons were built on (`params.condition_column`). A multi-factor analysis has no such
 * column, its samples sit in cells, and the backend records the cell of each one: that map is used
 * as is, without reading the sheet.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import api from '@/utils/api';
import { useSampleConditionMap } from '@/hooks/useSampleConditionMap';
import { DatasetStatus, DatasetType, type Dataset } from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

function sheet(id: string, column_mapping?: Record<string, string>): Dataset {
  return {
    id,
    project_id: 'p1',
    name: id,
    type: DatasetType.METADATA_SAMPLE,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    column_mapping,
  };
}

/** Both columns separate the samples, in two different ways. */
const ROWS = [
  { sample_id: 's1', condition: 'treated', genotype: 'KO' },
  { sample_id: 's2', condition: 'treated', genotype: 'WT' },
  { sample_id: 's3', condition: 'control', genotype: 'KO' },
  { sample_id: 's4', condition: 'control', genotype: 'WT' },
];

function renderMap(...args: Parameters<typeof useSampleConditionMap>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
  return renderHook(() => useSampleConditionMap(...args), { wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.post.mockResolvedValue({ data: { data: ROWS } });
});

describe('useSampleConditionMap', () => {
  it('uses the analysis condition column', async () => {
    const { result } = renderMap(sheet('samples-1'), { conditionColumn: 'genotype' });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({ s1: 'KO', s2: 'WT', s3: 'KO', s4: 'WT' });
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/samples-1/query', { limit: 5000 });
  });

  it('matches the analysis column without regard to case', async () => {
    const { result } = renderMap(sheet('samples-1'), { conditionColumn: 'Genotype' });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({ s1: 'KO', s2: 'WT', s3: 'KO', s4: 'WT' });
  });

  it('does not fall back on the condition column for a sample the analysis column leaves blank', async () => {
    mockApi.post.mockResolvedValue({
      data: {
        data: [
          { sample_id: 's1', condition: 'treated', genotype: 'KO' },
          { sample_id: 's2', condition: 'treated', genotype: null },
        ],
      },
    });
    const { result } = renderMap(sheet('samples-1'), { conditionColumn: 'genotype' });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({ s1: 'KO' });
  });

  it('keeps one answer per column for the same sheet', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    const samples = sheet('samples-1');
    const byGenotype = renderHook(() => useSampleConditionMap(samples, { conditionColumn: 'genotype' }), {
      wrapper,
    });
    const byDefault = renderHook(() => useSampleConditionMap(samples), { wrapper });

    await waitFor(() => expect(byGenotype.result.current.data).toBeDefined());
    await waitFor(() => expect(byDefault.result.current.data).toBeDefined());
    expect(byGenotype.result.current.data).toEqual({ s1: 'KO', s2: 'WT', s3: 'KO', s4: 'WT' });
    expect(byDefault.result.current.data).toEqual({
      s1: 'treated',
      s2: 'treated',
      s3: 'control',
      s4: 'control',
    });
  });

  it('returns sample cells without querying', () => {
    const cells = { s1: 'ctrl · T0', s2: 'ctrl · T6', s3: 'expo · T0' };
    const { result } = renderMap(sheet('samples-1'), {
      conditionColumn: 'genotype',
      sampleCells: cells,
    });

    // As is, at once: not a copy, and not after a round trip.
    expect(result.current.data).toBe(cells);
    expect(result.current.isLoading).toBe(false);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('returns sample cells for an analysis whose sheet is not known', () => {
    const cells = { s1: 'ctrl · T0' };
    const { result } = renderMap(undefined, { sampleCells: cells });

    expect(result.current.data).toBe(cells);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('reads the mapped condition column, then `condition`, without options (as before)', async () => {
    const mapped = renderMap(sheet('samples-2', { condition: 'genotype' }));
    await waitFor(() => expect(mapped.result.current.data).toBeDefined());
    expect(mapped.result.current.data).toEqual({ s1: 'KO', s2: 'WT', s3: 'KO', s4: 'WT' });

    const plain = renderMap(sheet('samples-3'));
    await waitFor(() => expect(plain.result.current.data).toBeDefined());
    expect(plain.result.current.data).toEqual({
      s1: 'treated',
      s2: 'treated',
      s3: 'control',
      s4: 'control',
    });
  });

  it('falls back on the mapped column when the analysis column is not in the sheet', async () => {
    const { result } = renderMap(sheet('samples-1'), { conditionColumn: 'nothing_like_it' });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({
      s1: 'treated',
      s2: 'treated',
      s3: 'control',
      s4: 'control',
    });
  });

  it('asks for nothing without a sheet', () => {
    const { result } = renderMap(undefined);

    expect(result.current.data).toBeUndefined();
    expect(mockApi.post).not.toHaveBeenCalled();
  });
});
