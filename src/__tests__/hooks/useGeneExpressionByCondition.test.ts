/**
 * One gene's expression, grouped by the two conditions of a comparison.
 *
 * `parseConditions` and `groupByCondition` are pinned in `geneCardSources.test.ts`; this covers
 * the hook, which takes the two conditions from the caller when it has them (the contrast metadata
 * of a multi-factor analysis) and from the comparison name when it has not.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import api from '@/utils/api';
import { useGeneExpressionByCondition } from '@/hooks/useGeneExpressionByCondition';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

const BY_SAMPLE = { S1: 'expo', S2: 'expo', S3: 'ctrl', S4: 'ctrl' };

function render(extra: Record<string, unknown> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
  return renderHook(
    () =>
      useGeneExpressionByCondition({
        matrixDatasetId: 'mtx-1',
        gene: 'G1',
        comparisonName: 'expo_vs_ctrl_at_T6',
        sampleIds: ['S1', 'S2', 'S3', 'S4'],
        conditionBySample: BY_SAMPLE,
        ...extra,
      }),
    { wrapper }
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.post.mockResolvedValue({
    data: {
      columns: ['gene_id', 'S1', 'S2', 'S3', 'S4'],
      data: [{ gene_id: 'G1', S1: 5, S2: 6, S3: 1, S4: 2 }],
    },
  });
});

describe('useGeneExpressionByCondition', () => {
  it('explicit conditions override name parsing', async () => {
    const { result } = render({ conditions: ['expo', 'ctrl'] });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.groups.map((g) => g.name)).toEqual(['expo', 'ctrl']);
    expect(result.current.data?.groups.map((g) => g.values)).toEqual([
      [5, 6],
      [1, 2],
    ]);
  });

  it('reads the two conditions from the name when it is given none', async () => {
    // `expo_vs_ctrl_at_T6` reads as "expo" against "ctrl_at_T6": the second matches no sample.
    // This is the multi-factor case the explicit conditions exist for.
    const { result } = render();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.groups.map((g) => g.name)).toEqual(['expo']);
  });

  it('asks the matrix for the gene and the comparison samples, as before', async () => {
    const { result } = render({ conditions: ['expo', 'ctrl'] });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/mtx-1/query', {
      gene_ids: ['G1'],
      sample_ids: ['S1', 'S2', 'S3', 'S4'],
      limit: 1,
    });
  });

  it('keeps the conditions in the cache key: the same gene under other conditions is another answer', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    const { result, rerender } = renderHook(
      ({ conditions }: { conditions: [string, string] }) =>
        useGeneExpressionByCondition({
          matrixDatasetId: 'mtx-1',
          gene: 'G1',
          comparisonName: 'expo_vs_ctrl_at_T6',
          sampleIds: ['S1', 'S2', 'S3', 'S4'],
          conditionBySample: BY_SAMPLE,
          conditions,
        }),
      { wrapper, initialProps: { conditions: ['expo', 'ctrl'] as [string, string] } }
    );
    await waitFor(() => expect(result.current.data?.groups.map((g) => g.name)).toEqual(['expo', 'ctrl']));

    // Swapped: the first group is now `ctrl`. A shared key would serve the cached `expo` first.
    rerender({ conditions: ['ctrl', 'expo'] });
    await waitFor(() => expect(result.current.data?.groups.map((g) => g.name)).toEqual(['ctrl', 'expo']));
  });
});
