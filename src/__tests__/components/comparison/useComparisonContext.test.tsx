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

function render(
  degMetadata: Record<string, unknown>,
  comparisonName = 'KO_vs_WT',
  extraDatasets: Dataset[] = [],
  /** The client's own retry rule: the default one retries a failed read after a second. */
  retry: boolean | number = false
) {
  const datasets = [
    dataset('samples-1', DatasetType.METADATA_SAMPLE),
    dataset('deg-1', DatasetType.DEG, { comparison_name: 'KO_vs_WT', ...degMetadata }),
    ...extraDatasets,
  ];
  mockUseProject.mockReturnValue({ data: undefined } as ReturnType<typeof useProject>);
  mockUseProjectDatasets.mockReturnValue({
    data: datasets,
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useProjectDatasets>);

  // `retryDelay`: a retry that does happen must not make a test wait the client's default second.
  const client = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 1 } } });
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

describe('useComparisonContext — what the reading page prints about the contrast', () => {
  it('exposes the contrast of the DEG dataset, read once', () => {
    const { result, rerender } = render({ contrast: contrast({ test: ['s1', 's2'], reference: ['s3'] }) });

    expect(result.current.contrast).toMatchObject({
      label: 'KO vs WT at T6',
      test: { treatment: 'KO', time: 'T6' },
      n_test: 2,
      n_ref: 1,
    });
    const first = result.current.contrast;
    rerender();
    expect(result.current.contrast).toBe(first);
  });

  it('exposes no contrast for an analysis that wrote none, nor for one it cannot read', () => {
    expect(render({}).result.current.contrast).toBeNull();
    expect(render({ contrast: { label: 'KO vs WT' } }).result.current.contrast).toBeNull();
  });

  it('exposes the analysis record once it is read, none before', async () => {
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/analyses/a1') {
        return {
          data: {
            id: 'a1',
            project_id: 'p1',
            name: 'Run',
            samples_dataset_id: null,
            params: { design_spec: { version: 1, factors: [], contrasts: [] } },
            intermediate_dataset_ids: {},
          },
        };
      }
      throw new Error(`unexpected GET ${url}`);
    });
    const { result } = render({ analysis_id: 'a1' });

    expect(result.current.analysis).toBeUndefined();
    await waitFor(() => expect(result.current.analysis?.id).toBe('a1'));
    expect(result.current.analysis?.params.design_spec).toEqual({
      version: 1,
      factors: [],
      contrasts: [],
    });
  });
});

describe('useComparisonContext — the sheet of the analysis', () => {
  /** The first sheet of the study knows no genotype; the one of the analysis does. */
  const OWN_SHEET_ROWS = [
    { sample_id: 'g1', condition: 'x', genotype: 'KO' },
    { sample_id: 'g2', condition: 'x', genotype: 'KO' },
    { sample_id: 'g3', condition: 'x', genotype: 'WT' },
  ];
  const ownSheet = () => [dataset('samples-2', DatasetType.METADATA_SAMPLE)];
  const analysisRecord = (overrides: Record<string, unknown> = {}) => ({
    id: 'a1',
    project_id: 'p1',
    name: 'Run',
    samples_dataset_id: 'samples-2',
    params: { condition_column: 'genotype' },
    intermediate_dataset_ids: {},
    ...overrides,
  });

  beforeEach(() => {
    mockApi.post.mockImplementation(async (url: string) => ({
      data: { data: url === '/datasets/samples-2/query' ? OWN_SHEET_ROWS : SHEET_ROWS },
    }));
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/analyses/a1') return { data: analysisRecord() };
      throw new Error(`unexpected GET ${url}`);
    });
  });

  it("reads the samples of an old analysis in the analysis' sheet, by its column", async () => {
    const { result } = render({ analysis_id: 'a1' }, 'KO_vs_WT', ownSheet());

    await waitFor(() => expect(result.current.samples.sampleIds).toEqual(['g1', 'g2', 'g3']));
    expect(result.current.samples.conditionMap).toEqual({ g1: 'KO', g2: 'KO', g3: 'WT' });
    // The first sheet of the study was never read, not even before the analysis arrived.
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything());
  });

  it('reads the cells of a multi-factor analysis, without reading any sheet', async () => {
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/analyses/a1') {
        return {
          data: analysisRecord({
            params: { design_spec: { version: 1, factors: [], contrasts: [] } },
            intermediate_dataset_ids: { vst: 'vst-1' },
          }),
        };
      }
      throw new Error(`unexpected GET ${url}`);
    });
    const vst = dataset('vst-1', DatasetType.MATRIX, {
      source: 'vst',
      analysis_id: 'a1',
      sample_cells: { c1: 'KO · T6', c2: 'KO · T6', c3: 'WT · T6' },
    });
    const { result } = render(
      { analysis_id: 'a1', contrast: contrast({ test: ['c1', 'c2'], reference: ['c3'] }) },
      'KO_vs_WT',
      [...ownSheet(), vst]
    );

    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/analyses/a1'));
    await settle();
    expect(result.current.samples.sampleIds).toEqual(['c1', 'c2', 'c3']);
    // (The gene map reads its own matrix: only the sample sheets are in question.)
    const sheetReads = mockApi.post.mock.calls.filter(([url]) => /\/samples-\d\/query$/.test(url));
    expect(sheetReads).toEqual([]);
  });

  it("keeps the study's first sheet when the analysis cannot be read", async () => {
    mockApi.get.mockRejectedValue(new Error('analysis unavailable'));
    const { result } = render({ analysis_id: 'a1' }, 'KO_vs_WT', ownSheet());

    await waitFor(() => expect(result.current.samples.sampleIds).toEqual(['s1', 's2', 's3', 's4']));
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/samples-1/query', { limit: 5000 });
  });

  /** What axios rejects with for an HTTP error. */
  const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });

  it('falls back at once, without a retry, when the analysis is gone (404)', async () => {
    mockApi.get.mockRejectedValue(httpError(404));
    // A client that retries by default (3 times, the first after a second).
    const { result } = render({ analysis_id: 'a1' }, 'KO_vs_WT', ownSheet(), 3);

    await waitFor(() => expect(result.current.samples.sampleIds).toEqual(['s1', 's2', 's3', 's4']), {
      timeout: 400,
    });
    expect(mockApi.get.mock.calls.filter(([url]) => url === '/analyses/a1')).toHaveLength(1);
  });

  // A server hiccup is not an absent analysis: the sheet of the analysis is worth one more try
  // before the study's first sheet (which may group the samples another way) stands in.
  it('retries the analysis read once on a server error, and then reads the analysis sheet', async () => {
    mockApi.post.mockImplementation(async (url: string) => ({
      data: {
        data:
          url === '/datasets/samples-2/query'
            ? [
                { sample_id: 'g1', condition: 'x', genotype: 'KO' },
                { sample_id: 'g2', condition: 'x', genotype: 'WT' },
              ]
            : SHEET_ROWS,
      },
    }));
    mockApi.get
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValue({
        data: {
          id: 'a1',
          project_id: 'p1',
          name: 'Run',
          samples_dataset_id: 'samples-2',
          params: { condition_column: 'genotype' },
          intermediate_dataset_ids: {},
        },
      });
    const { result } = render({ analysis_id: 'a1' }, 'KO_vs_WT', ownSheet());

    await waitFor(() => expect(result.current.samples.sampleIds).toEqual(['g1', 'g2']));
    expect(mockApi.get.mock.calls.filter(([url]) => url === '/analyses/a1')).toHaveLength(2);
    // The study's first sheet was never read, not even while the retry was pending.
    expect(mockApi.post).not.toHaveBeenCalledWith('/datasets/samples-1/query', expect.anything());
  });

  it('retries a network error once too, then falls back on the first sheet', async () => {
    mockApi.get.mockRejectedValue(new Error('Network Error'));
    const { result } = render({ analysis_id: 'a1' }, 'KO_vs_WT', ownSheet());

    await waitFor(() => expect(result.current.samples.sampleIds).toEqual(['s1', 's2', 's3', 's4']));
    expect(mockApi.get.mock.calls.filter(([url]) => url === '/analyses/a1')).toHaveLength(2);
  });

  it("keeps the study's first sheet, and asks for no analysis, when the dataset names none", async () => {
    const { result } = render({});

    await waitFor(() => expect(result.current.samples.sampleIds).toEqual(['s1', 's2', 's3', 's4']));
    expect(mockApi.get).not.toHaveBeenCalled();
  });
});
