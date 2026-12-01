/**
 * The samples a comparison screen resolves from the DEG dataset it opens.
 *
 * The project and its datasets are stubbed (they are other hooks' business); the sheet of samples
 * is read through the real `useComparisonSamples`, over a mocked `api`. What matters here is the
 * wiring: the contrast metadata of the DEG dataset reaches the selection, and an old analysis, or
 * a metadata that does not fit the sheet, still gets its samples from the comparison name.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import api from '@/utils/api';
import { useComparisonContext } from '@/components/comparison/useComparisonContext';
import { useProject, useProjectDatasets } from '@/hooks/useProjectData';
import { DatasetStatus, DatasetType, type Dataset } from '@/types';

jest.mock('@/utils/api');
jest.mock('@/hooks/useProjectData', () => ({
  useProject: jest.fn(),
  useProjectDatasets: jest.fn(),
}));
const mockApi = api as jest.Mocked<typeof api>;
const mockUseProject = jest.mocked(useProject);
const mockUseProjectDatasets = jest.mocked(useProjectDatasets);

const dataset = (
  id: string,
  type: DatasetType,
  dataset_metadata?: Record<string, unknown>
): Dataset => ({
  id,
  project_id: 'p1',
  name: id,
  type,
  status: DatasetStatus.READY,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  dataset_metadata,
});

/** The sheet: a `condition` column, which the comparison names below read. */
const SHEET_ROWS = [
  { sample_id: 's1', condition: 'KO' },
  { sample_id: 's2', condition: 'KO' },
  { sample_id: 's3', condition: 'WT' },
  { sample_id: 's4', condition: 'WT' },
];

const contrast = (samples: { test: string[]; reference: string[] }) => ({
  kind: 'pairwise',
  test: { treatment: 'KO', time: 'T6' },
  reference: { treatment: 'WT', time: 'T6' },
  label: 'KO vs WT at T6',
  test_label: 'KO · T6',
  reference_label: 'WT · T6',
  test_samples: samples.test,
  reference_samples: samples.reference,
  n_test: samples.test.length,
  n_ref: samples.reference.length,
});

function render(degMetadata: Record<string, unknown>, comparisonName = 'KO_vs_WT') {
  const datasets = [
    dataset('samples-1', DatasetType.METADATA_SAMPLE),
    dataset('deg-1', DatasetType.DEG, { comparison_name: 'KO_vs_WT', ...degMetadata }),
  ];
  mockUseProject.mockReturnValue({ data: undefined } as ReturnType<typeof useProject>);
  mockUseProjectDatasets.mockReturnValue({
    data: datasets,
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useProjectDatasets>);

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
  return renderHook(
    () => useComparisonContext({ projectId: 'p1', comparisonName, globalDatasetId: 'deg-1' }),
    { wrapper }
  );
}

/** Let the sheet's query land: the contrast must hold once the sheet has been read, not only before. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.post.mockResolvedValue({ data: { data: SHEET_ROWS } });
});

describe('useComparisonContext — samples', () => {
  it('reads the samples and the sides from the contrast metadata of the DEG dataset', async () => {
    const { result } = render({ contrast: contrast({ test: ['s1', 's2'], reference: ['s3'] }) });

    await waitFor(() => expect(mockApi.post).toHaveBeenCalled());
    await settle();
    expect(result.current.samples).toEqual({
      sampleIds: ['s1', 's2', 's3'],
      conditionMap: { s1: 'KO · T6', s2: 'KO · T6', s3: 'WT · T6' },
      conditions: { left: 'KO · T6', right: 'WT · T6' },
    });
  });

  it('reads the comparison name for an analysis with no contrast metadata', async () => {
    const { result } = render({});

    await waitFor(() => expect(result.current.samples.sampleIds.length).toBeGreaterThan(0));
    expect(result.current.samples).toEqual({
      sampleIds: ['s1', 's2', 's3', 's4'],
      conditionMap: { s1: 'KO', s2: 'KO', s3: 'WT', s4: 'WT' },
      conditions: { left: 'KO', right: 'WT' },
    });
  });

  it('falls back to the comparison name when the contrast samples are not in the sheet', async () => {
    const { result } = render({ contrast: contrast({ test: ['x1', 'x2'], reference: ['x3'] }) });

    // Until the sheet is there the metadata stands; once it is, and knows none of these samples,
    // the name is read.
    await waitFor(() =>
      expect(result.current.samples.sampleIds).toEqual(['s1', 's2', 's3', 's4'])
    );
    expect(result.current.samples.conditions).toEqual({ left: 'KO', right: 'WT' });
  });

  it('ignores a contrast it cannot read, as for an old analysis', async () => {
    const { result } = render({ contrast: { label: 'KO vs WT' } });

    await waitFor(() => expect(result.current.samples.sampleIds.length).toBeGreaterThan(0));
    expect(result.current.samples.conditions).toEqual({ left: 'KO', right: 'WT' });
  });
});
