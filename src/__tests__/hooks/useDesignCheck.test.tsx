import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';

import { useDesignCheck } from '@/hooks/useDesignCheck';
import type { DesignCheck, DesignSpec } from '@/types';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { post: jest.fn() },
}));

import api from '@/utils/api';

const mockedApi = api as jest.Mocked<typeof api>;

const SPEC: DesignSpec = {
  version: 1,
  factors: [
    { column: 'treatment', role: 'studied', reference: 'ctrl' },
    { column: 'donor', role: 'pairing' },
  ],
  contrasts: [
    {
      name: 'expo_vs_ctrl',
      kind: 'pairwise',
      test: { treatment: 'expo' },
      reference: { treatment: 'ctrl' },
    },
  ],
};
const OTHER_SPEC: DesignSpec = { ...SPEC, contrasts: [] };

function check(formula: string): DesignCheck {
  return {
    sample_id_column: 'sample_id',
    columns: [{ column: 'treatment', levels: ['ctrl', 'expo'], n_missing: 0, numeric: false }],
    cells: [{ id: 'c1', label: 'ctrl', levels: { treatment: 'ctrl' }, n: 3 }],
    formula,
    adjusted_for: ['donor'],
    n_samples: 6,
    residual_df: 3,
    excluded_samples: [],
    contrasts: [{ name: 'expo_vs_ctrl', label: 'expo vs ctrl', estimable: true, n_test: 3, n_ref: 3 }],
    problems: [],
    ok: true,
  };
}

interface Input {
  matrixDatasetId: string | null;
  samplesDatasetId: string | null;
  spec: DesignSpec;
}

function setup(initial: Input) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook((input: Input) => useDesignCheck({ projectId: 'p1', ...input }), {
    wrapper,
    initialProps: initial,
  });
}

const READY: Input = { matrixDatasetId: 'm1', samplesDatasetId: 's1', spec: SPEC };

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useDesignCheck', () => {
  it('posts the snake_case body to the design-check route and returns the check', async () => {
    mockedApi.post.mockResolvedValue({ data: check('~ donor + treatment') });
    const { result } = setup(READY);

    await waitFor(() => expect(result.current.check?.formula).toBe('~ donor + treatment'));
    expect(mockedApi.post).toHaveBeenCalledTimes(1);
    expect(mockedApi.post).toHaveBeenCalledWith('/analyses/design-check', {
      project_id: 'p1',
      matrix_dataset_id: 'm1',
      samples_dataset_id: 's1',
      design_spec: SPEC,
    });
    expect(result.current.isChecking).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('does not post without a samples dataset, nor without a matrix dataset', async () => {
    const { result, rerender } = setup({ ...READY, samplesDatasetId: null });
    expect(result.current.check).toBeUndefined();
    expect(result.current.isChecking).toBe(false);

    rerender({ ...READY, matrixDatasetId: null });
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockedApi.post).not.toHaveBeenCalled();
    expect(result.current.check).toBeUndefined();
    expect(result.current.isChecking).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('maps a refusal to its text, and an unreadable failure to a fallback', async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { status: 404, data: { detail: 'Dataset not found in this project.' } },
    });
    const { result, rerender } = setup(READY);
    await waitFor(() => expect(result.current.error).toBe('Dataset not found in this project.'));
    expect(result.current.check).toBeUndefined();
    expect(result.current.isChecking).toBe(false);

    mockedApi.post.mockRejectedValueOnce(new Error('Network Error'));
    rerender({ ...READY, samplesDatasetId: 's2' });
    await waitFor(() => expect(result.current.error).toBe('Could not check the design. Please try again.'));
  });

  describe('refetch', () => {
    it('asks again after a failure, and the retry replaces the error', async () => {
      mockedApi.post.mockRejectedValueOnce(new Error('Network Error'));
      mockedApi.post.mockResolvedValueOnce({ data: check('~ donor + treatment') });
      const { result } = setup(READY);
      await waitFor(() => expect(result.current.error).not.toBeNull());
      expect(mockedApi.post).toHaveBeenCalledTimes(1);

      act(() => result.current.refetch());
      await waitFor(() => expect(result.current.check?.formula).toBe('~ donor + treatment'));
      expect(mockedApi.post).toHaveBeenCalledTimes(2);
      expect(result.current.error).toBeNull();
    });

    it('lets the error win over a check of the same spec that a refetch could not renew', async () => {
      mockedApi.post.mockResolvedValueOnce({ data: check('~ donor + treatment') });
      const { result } = setup(READY);
      await waitFor(() => expect(result.current.check).toBeDefined());

      mockedApi.post.mockRejectedValueOnce(new Error('Network Error'));
      act(() => result.current.refetch());
      await waitFor(() => expect(result.current.error).not.toBeNull());
      expect(result.current.check).toBeUndefined();
    });

    it('does nothing until both datasets are set', async () => {
      const { result } = setup({ ...READY, samplesDatasetId: null });
      act(() => result.current.refetch());
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockedApi.post).not.toHaveBeenCalled();
    });
  });

  describe('when the spec changes', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    /** Advances the clock, then lets what that set off (the debounced render, the request, the
     *  query's own zero-delay notification) run to the end. */
    const flush = async (ms: number) => {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
    };

    it('waits 400 ms before posting, and hides the previous check meanwhile', async () => {
      mockedApi.post.mockResolvedValueOnce({ data: check('~ donor + treatment') });
      const { result, rerender } = setup(READY);
      await flush(0);
      expect(result.current.check?.formula).toBe('~ donor + treatment');

      mockedApi.post.mockResolvedValueOnce({ data: check('~ treatment') });
      rerender({ ...READY, spec: OTHER_SPEC });
      expect(result.current.check).toBeUndefined();
      expect(result.current.isChecking).toBe(true);

      await flush(399);
      expect(mockedApi.post).toHaveBeenCalledTimes(1);
      expect(result.current.check).toBeUndefined();

      await flush(1);
      expect(mockedApi.post).toHaveBeenCalledTimes(2);
      expect(mockedApi.post).toHaveBeenLastCalledWith(
        '/analyses/design-check',
        expect.objectContaining({ design_spec: OTHER_SPEC }),
      );
      expect(result.current.check?.formula).toBe('~ treatment');
      expect(result.current.isChecking).toBe(false);
    });

    it('posts only the last spec of a burst of edits', async () => {
      mockedApi.post.mockResolvedValue({ data: check('~ donor + treatment') });
      const { result, rerender } = setup(READY);
      await flush(0);
      mockedApi.post.mockClear();

      rerender({ ...READY, spec: { ...SPEC, contrasts: [] } });
      await flush(300);
      rerender({ ...READY, spec: { ...SPEC, factors: [SPEC.factors[0]], contrasts: [] } });
      await flush(300);
      expect(mockedApi.post).not.toHaveBeenCalled();
      await flush(100);

      expect(mockedApi.post).toHaveBeenCalledTimes(1);
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/analyses/design-check',
        expect.objectContaining({
          design_spec: { ...SPEC, factors: [SPEC.factors[0]], contrasts: [] },
        }),
      );
      expect(result.current.check).toBeDefined();
    });

    it('never presents the previous spec’s check as current while the new one loads', async () => {
      mockedApi.post.mockResolvedValueOnce({ data: check('~ donor + treatment') });
      const { result, rerender } = setup(READY);
      await flush(0);
      expect(result.current.check).toBeDefined();

      let resolveSecond: (value: { data: DesignCheck }) => void = () => {};
      mockedApi.post.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
      rerender({ ...READY, spec: OTHER_SPEC });
      await flush(400);
      expect(mockedApi.post).toHaveBeenCalledTimes(2);
      // The request is in flight: the first check is kept by the query as a placeholder,
      // but it is not the answer to the spec on screen.
      expect(result.current.check).toBeUndefined();
      expect(result.current.isChecking).toBe(true);

      resolveSecond({ data: check('~ treatment') });
      await flush(0);
      expect(result.current.check?.formula).toBe('~ treatment');
      expect(result.current.isChecking).toBe(false);
    });

    it('does not show the error of a previous spec once the spec has changed', async () => {
      mockedApi.post.mockRejectedValueOnce({
        response: { status: 422, data: { detail: [{ loc: [], msg: 'The sheet is unreadable.', type: 'sheet_unreadable' }] } },
      });
      const { result, rerender } = setup(READY);
      await flush(0);
      expect(result.current.error).toBe('The sheet is unreadable.');

      mockedApi.post.mockResolvedValueOnce({ data: check('~ treatment') });
      rerender({ ...READY, spec: OTHER_SPEC });
      expect(result.current.error).toBeNull();
      await flush(400);
      expect(result.current.check?.formula).toBe('~ treatment');
      expect(result.current.error).toBeNull();
    });

    it('shows the error and no check when a spec fails after the previous one succeeded', async () => {
      mockedApi.post.mockResolvedValueOnce({ data: check('~ donor + treatment') });
      const { result, rerender } = setup(READY);
      await flush(0);
      expect(result.current.check?.formula).toBe('~ donor + treatment');
      expect(result.current.error).toBeNull();

      mockedApi.post.mockRejectedValueOnce({
        response: { status: 422, data: { detail: [{ loc: [], msg: 'Too many contrasts.', type: 'value_error' }] } },
      });
      rerender({ ...READY, spec: OTHER_SPEC });
      await flush(400);

      expect(mockedApi.post).toHaveBeenCalledTimes(2);
      expect(result.current.check).toBeUndefined();
      expect(result.current.error).toBe('Too many contrasts.');
      expect(result.current.isChecking).toBe(false);
    });

    it('does not post the old spec when the datasets and the spec change in the same render', async () => {
      mockedApi.post.mockResolvedValue({ data: check('~ donor + treatment') });
      const { result, rerender } = setup(READY);
      await flush(0);
      mockedApi.post.mockClear();

      rerender({ matrixDatasetId: 'm2', samplesDatasetId: 's2', spec: OTHER_SPEC });
      expect(result.current.check).toBeUndefined();
      expect(result.current.isChecking).toBe(true);
      await flush(399);
      expect(mockedApi.post).not.toHaveBeenCalled();

      await flush(1);
      expect(mockedApi.post).toHaveBeenCalledTimes(1);
      expect(mockedApi.post).toHaveBeenCalledWith('/analyses/design-check', {
        project_id: 'p1',
        matrix_dataset_id: 'm2',
        samples_dataset_id: 's2',
        design_spec: OTHER_SPEC,
      });
    });

    it('asks at once for new datasets when the spec has not changed', async () => {
      mockedApi.post.mockResolvedValue({ data: check('~ donor + treatment') });
      const { rerender } = setup(READY);
      await flush(0);
      mockedApi.post.mockClear();

      rerender({ ...READY, samplesDatasetId: 's2' });
      await flush(0);
      expect(mockedApi.post).toHaveBeenCalledTimes(1);
    });
  });
});
