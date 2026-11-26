/**
 * La liste des jeux d'une étude : une seule requête, la même pour tous ses lecteurs (la page
 * d'étude, la lecture, Comparer, l'assistant). Une analyse écrit 1 VST + N DEG + N enrichissements :
 * trois relances de 16 comparaisons dépassent 100 jeux, et le serveur liste les plus récents
 * d'abord. Sous une page de 100, les plus anciens (la feuille d'échantillons, la matrice, la
 * première analyse) sortaient de la liste et la page d'étude disait des choses fausses. La page
 * demande donc le maximum du serveur, 500.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import api from '@/utils/api';
import { useProjectDatasets } from '@/hooks/useProjectData';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

function renderDatasets() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useProjectDatasets('p1'), { wrapper });
  return { ...view, client };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.get.mockResolvedValue({ data: [] });
});

describe('useProjectDatasets', () => {
  it("asks for the server's largest page, 500, not 100", async () => {
    const { result } = renderDatasets();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockApi.get).toHaveBeenCalledTimes(1);
    expect(mockApi.get).toHaveBeenCalledWith('/datasets/project/p1', {
      params: { page: 1, page_size: 500 },
    });
  });

  it('keeps one cache entry for every caller that does not choose a page', async () => {
    const { result, client } = renderDatasets();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.getQueryCache().findAll({ queryKey: ['datasets', 'project', 'p1'] })).toHaveLength(1);
    expect(client.getQueryData(['datasets', 'project', 'p1', 1, 500])).toEqual([]);
  });
});
