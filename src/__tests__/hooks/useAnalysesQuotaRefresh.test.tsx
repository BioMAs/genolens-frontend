import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';

import { useAnalyses, useAnalysis } from '@/hooks/useAnalyses';
import { SelfServiceAnalysis, SelfServiceAnalysisStatus } from '@/types';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

import api from '@/utils/api';

const mockedApi = api as jest.Mocked<typeof api>;

// Le compteur d'analyses avance à la FIN du worker, pas au lancement : le solde
// affiché (/users/me, cache 5 min) doit être relu quand le polling voit une
// analyse quitter PENDING/RUNNING, sinon il reste celui d'avant pendant 5 min.

function makeAnalysis(overrides: Partial<SelfServiceAnalysis> = {}): SelfServiceAnalysis {
  return {
    id: 'a-1',
    project_id: 'p-1',
    name: 'Tumour vs normal',
    status: SelfServiceAnalysisStatus.RUNNING,
    current_step: 'running_pipeline',
    progress_log: [],
    error_message: null,
    created_at: '2026-11-30T12:00:00Z',
    updated_at: '2026-11-30T12:00:00Z',
    ...overrides,
  } as SelfServiceAnalysis;
}

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function withClient(qc: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

const profileRefreshes = (invalidate: jest.SpyInstance) =>
  invalidate.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === 'userProfile').length;

describe('useAnalysis — solde de quota relu à la fin d’une analyse', () => {
  beforeEach(() => jest.clearAllMocks());

  it('relit /users/me quand l’analyse passe de RUNNING à DONE', async () => {
    mockedApi.get.mockResolvedValue({ data: makeAnalysis({ status: SelfServiceAnalysisStatus.DONE }) });
    const qc = makeClient();
    // updatedAt: 0 rend le cache périmé : le hook refait la requête au montage.
    qc.setQueryData(['analysis', 'a-1'], makeAnalysis(), { updatedAt: 0 });
    const invalidate = jest.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useAnalysis('a-1'), { wrapper: withClient(qc) });

    await waitFor(() => expect(result.current.data?.status).toBe(SelfServiceAnalysisStatus.DONE));
    expect(profileRefreshes(invalidate)).toBe(1);
  });

  it('ne relit rien tant que l’analyse tourne encore', async () => {
    mockedApi.get.mockResolvedValue({ data: makeAnalysis({ current_step: 'enrichment' }) });
    const qc = makeClient();
    qc.setQueryData(['analysis', 'a-1'], makeAnalysis(), { updatedAt: 0 });
    const invalidate = jest.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useAnalysis('a-1'), { wrapper: withClient(qc) });

    await waitFor(() => expect(result.current.data?.current_step).toBe('enrichment'));
    expect(profileRefreshes(invalidate)).toBe(0);
  });

  it('ne relit rien au premier chargement d’une analyse déjà terminée', async () => {
    mockedApi.get.mockResolvedValue({ data: makeAnalysis({ status: SelfServiceAnalysisStatus.DONE }) });
    const qc = makeClient();
    const invalidate = jest.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useAnalysis('a-1'), { wrapper: withClient(qc) });

    await waitFor(() => expect(result.current.data?.status).toBe(SelfServiceAnalysisStatus.DONE));
    expect(profileRefreshes(invalidate)).toBe(0);
  });
});

describe('useAnalyses — solde de quota relu à la fin d’une analyse', () => {
  beforeEach(() => jest.clearAllMocks());

  it('relit /users/me quand une analyse de la liste se termine', async () => {
    const other = makeAnalysis({ id: 'a-0', status: SelfServiceAnalysisStatus.DONE });
    mockedApi.get.mockResolvedValue({
      data: {
        items: [other, makeAnalysis({ status: SelfServiceAnalysisStatus.FAILED })],
        total: 2,
      },
    });
    const qc = makeClient();
    qc.setQueryData(['analyses', 'p-1'], { items: [other, makeAnalysis()], total: 2 }, { updatedAt: 0 });
    const invalidate = jest.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useAnalyses('p-1'), { wrapper: withClient(qc) });

    await waitFor(() =>
      expect(result.current.data?.items[1].status).toBe(SelfServiceAnalysisStatus.FAILED),
    );
    expect(profileRefreshes(invalidate)).toBe(1);
  });

  it('ne relit rien si aucune analyse active n’a changé d’état', async () => {
    const list = {
      items: [makeAnalysis(), makeAnalysis({ id: 'a-0', status: SelfServiceAnalysisStatus.DONE })],
      total: 2,
    };
    mockedApi.get.mockResolvedValue({ data: { ...list, total: 3 } });
    const qc = makeClient();
    qc.setQueryData(['analyses', 'p-1'], list, { updatedAt: 0 });
    const invalidate = jest.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useAnalyses('p-1'), { wrapper: withClient(qc) });

    await waitFor(() => expect(result.current.data?.total).toBe(3));
    expect(profileRefreshes(invalidate)).toBe(0);
  });
});
