/**
 * Le plan d'une étude, lu dans la feuille d'échantillons de son analyse : la colonne de condition
 * de l'analyse ou, dans un plan à plusieurs facteurs, la cellule que le serveur a notée par
 * échantillon.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { buildSampleDesign, useSampleDesign } from '@/components/study/useSampleDesign';
import api from '@/utils/api';
import { DatasetStatus, DatasetType, type Dataset } from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

const ROWS = [
  { sample_id: 's1', condition: 'treated', genotype: 'KO', batch: 'B1' },
  { sample_id: 's2', condition: 'treated', genotype: 'WT', batch: 'B2' },
  { sample_id: 's3', condition: 'control', genotype: 'KO', batch: 'B1' },
  { sample_id: 's4', condition: 'control', genotype: 'WT', batch: 'B1' },
];

describe('buildSampleDesign', () => {
  it('groups by the mapped condition column, as before', () => {
    expect(buildSampleDesign(ROWS, {})).toEqual({
      groups: [
        { condition: 'treated', samples: 2, batches: ['B1', 'B2'] },
        { condition: 'control', samples: 2, batches: ['B1'] },
      ],
      hasBatch: true,
    });
  });

  it('groups by the analysis condition column', () => {
    expect(buildSampleDesign(ROWS, {}, { conditionColumn: 'Genotype' }).groups).toEqual([
      { condition: 'KO', samples: 2, batches: ['B1'] },
      { condition: 'WT', samples: 2, batches: ['B2', 'B1'] },
    ]);
  });

  it('groups by cell in design mode, in the order of the sheet, and leaves out an excluded sample', () => {
    const sampleCells = { s1: 'expo · T6', s2: 'ctrl · T6', s3: 'expo · T6' };

    expect(buildSampleDesign(ROWS, {}, { sampleCells })).toEqual({
      groups: [
        { condition: 'expo · T6', samples: 2, batches: ['B1'] },
        { condition: 'ctrl · T6', samples: 1, batches: ['B2'] },
      ],
      hasBatch: true,
    });
  });

  it('still lists the cells when the sheet could not be read', () => {
    expect(buildSampleDesign([], {}, { sampleCells: { s1: 'a', s2: 'b', s3: 'a' } })).toEqual({
      groups: [
        { condition: 'a', samples: 2, batches: [] },
        { condition: 'b', samples: 1, batches: [] },
      ],
      hasBatch: false,
    });
  });
});

describe('useSampleDesign', () => {
  const sheet: Dataset = {
    id: 'samples-1',
    project_id: 'p1',
    name: 'samples.tsv',
    type: DatasetType.METADATA_SAMPLE,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  };

  function renderDesign(...args: Parameters<typeof useSampleDesign>) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    return renderHook(() => useSampleDesign(...args), { wrapper });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.post.mockResolvedValue({ data: { data: ROWS } });
  });

  it('reads the sheet by the column of the analysis', async () => {
    const { result } = renderDesign(sheet, { conditionColumn: 'genotype' });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.groups.map((g) => g.condition)).toEqual(['KO', 'WT']);
  });

  it('keeps the cells when the sheet cannot be read', async () => {
    mockApi.post.mockRejectedValue(new Error('unreadable'));
    const { result } = renderDesign(sheet, { sampleCells: { s1: 'a', s2: 'b' } });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.isError).toBe(false);
    expect(result.current.data?.groups.map((g) => g.condition)).toEqual(['a', 'b']);
  });

  it('reports an unreadable sheet outside design mode', async () => {
    mockApi.post.mockRejectedValue(new Error('unreadable'));
    const { result } = renderDesign(sheet);

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it('waits for the sheet before showing cells, which it orders and fills with batches', async () => {
    const { result } = renderDesign(sheet, { sampleCells: { s2: 'b', s1: 'a' } });

    expect(result.current.data).toBeUndefined();
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.groups).toEqual([
      { condition: 'a', samples: 1, batches: ['B1'] },
      { condition: 'b', samples: 1, batches: ['B2'] },
    ]);
  });
});
