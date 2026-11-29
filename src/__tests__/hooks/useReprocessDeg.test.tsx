/**
 * Le retraitement DEG, tel que `ComparisonDetail` le lançait depuis le menu de son en-tête : la
 * même requête (`POST /datasets/{id}/reprocess`), le même sondage (toutes les 5 s, 10 min au plus)
 * et les mêmes messages. La page d'étude le porte, un par jeu DEG, dans « Method and quality ».
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import api from '@/utils/api';
import { useContrastScatter, type ContrastScatterResult } from '@/hooks/useContrastScatter';
import { useReprocessDeg } from '@/hooks/useReprocessDeg';
import type { ComparisonRef } from '@/components/MultiComparisonVenn';
import { DatasetStatus } from '@/types';

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useReprocessDeg('deg-1', 'p1'), { wrapper });
  return { ...hook, invalidate, client };
}

const status = (value: DatasetStatus) => ({ data: { id: 'deg-1', status: value } });

/** Avance d'un tour de sondage et laisse ses promesses se résoudre. */
const poll = async () => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockApi.post.mockResolvedValue({ data: {} });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useReprocessDeg', () => {
  it('is idle until started', () => {
    const { result } = setup();
    expect(result.current.reprocessing).toBe(false);
    expect(result.current.error).toBeNull();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('posts the reprocess request of the DEG dataset, then polls it until it is ready', async () => {
    mockApi.get.mockResolvedValueOnce(status(DatasetStatus.PROCESSING));
    mockApi.get.mockResolvedValueOnce(status(DatasetStatus.READY));
    const { result, invalidate } = setup();

    await act(async () => {
      result.current.start();
    });
    expect(mockApi.post).toHaveBeenCalledWith('/datasets/deg-1/reprocess');
    expect(result.current.reprocessing).toBe(true);

    await poll();
    expect(mockApi.get).toHaveBeenLastCalledWith('/datasets/deg-1');
    expect(result.current.reprocessing).toBe(true);

    await poll();
    expect(result.current.reprocessing).toBe(false);
    expect(result.current.error).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['datasets', 'project', 'p1'] });

    // Le sondage s'arrête une fois le jeu prêt.
    await poll();
    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  // R86 : la table, la lecture et Comparer comptent dans le nuage du volcano et dans les réponses
  // du nuage de contrastes. Un retraitement qui les laisse en cache laisse l'ancien compte sous le
  // bouton qui vient de le corriger.
  describe('what a finished reprocessing refreshes (R86)', () => {
    const cloud = (dataset: string) => ['visualization', 'volcano-cloud', dataset, 'KO_vs_WT', 5000];
    const scatter = (a: string, b: string) => [
      'contrast-scatter', a, 'KO_vs_WT', 'KO_vs_WT', b, 'HET_vs_WT', 'HET_vs_WT', 0.05, 0.58,
    ];

    /** Un cache plein de réponses d'avant, qui se redemandent à la valeur « fresh ». */
    function seededSetup() {
      const view = setup();
      const { client } = view;
      for (const key of [['visualization', 'volcano-cloud'], ['project'], ['contrast-scatter']]) {
        client.setQueryDefaults(key, { queryFn: async () => 'fresh' });
      }
      const keys = {
        cloud: cloud('deg-1'),
        otherCloud: cloud('deg-2'),
        summary: ['project', 'p1', 'summary'],
        otherSummary: ['project', 'p2', 'summary'],
        scatterFirst: scatter('deg-1', 'deg-2'),
        scatterSecond: scatter('deg-2', 'deg-1'),
        scatterOther: scatter('deg-2', 'deg-3'),
      };
      for (const key of Object.values(keys)) client.setQueryData(key, 'stale');
      return { ...view, keys };
    }

    async function reprocessUntilReady(result: { current: { start: () => void } }) {
      mockApi.get.mockResolvedValue(status(DatasetStatus.READY));
      await act(async () => {
        result.current.start();
      });
      await poll();
      await act(async () => {});
    }

    it('reads the volcano cloud of that dataset again, even when no screen shows it', async () => {
      const { result, client, keys } = seededSetup();
      await reprocessUntilReady(result);

      // `useVolcanoPoints` ne se relit pas au montage (`refetchOnMount: false`) : la lecture, pas
      // montée ici, ne verrait jamais le nouveau nuage si on se contentait de le marquer périmé.
      expect(client.getQueryData(keys.cloud)).toBe('fresh');
      expect(client.getQueryData(keys.otherCloud)).toBe('stale');
    });

    it('marks the project summary of that study stale, and no other study', async () => {
      const { result, client, keys } = seededSetup();
      await reprocessUntilReady(result);

      expect(client.getQueryState(keys.summary)?.isInvalidated).toBe(true);
      expect(client.getQueryState(keys.otherSummary)?.isInvalidated).toBe(false);
    });

    it('reads again every contrast scatter that reads the dataset, as first or as second (R89)', async () => {
      const { result, client, keys } = seededSetup();
      await reprocessUntilReady(result);

      // Redemandés sans écran qui les monte, comme le nuage : marqués périmés seulement, ils ne
      // seraient pas relus au montage de Comparer (voir le test de R89 plus bas).
      expect(client.getQueryData(keys.scatterFirst)).toBe('fresh');
      expect(client.getQueryData(keys.scatterSecond)).toBe('fresh');
      expect(client.getQueryData(keys.scatterOther)).toBe('stale');
      expect(client.getQueryState(keys.scatterOther)?.isInvalidated).toBe(false);
    });

    it('refreshes nothing while the reprocessing is not done, nor when it fails', async () => {
      const { result, client, keys } = seededSetup();
      mockApi.get.mockResolvedValue(status(DatasetStatus.FAILED));
      await act(async () => {
        result.current.start();
      });
      await poll();
      await act(async () => {});

      expect(client.getQueryData(keys.cloud)).toBe('stale');
      for (const key of [keys.summary, keys.scatterFirst, keys.scatterSecond]) {
        expect(client.getQueryState(key)?.isInvalidated).toBe(false);
      }
    });
  });

  // R89 : le retraitement vit sur la page d'étude, où aucun nuage de contrastes n'est monté quand il
  // finit. Marquer l'entrée périmée ne suffit pas : le client de l'application a
  // `refetchOnMount: false` (`QueryProvider`), et Comparer, monté plus tard, relirait l'ancienne
  // réponse. Le client de ce test porte la même option.
  describe('a contrast scatter opened after the reprocessing (R89)', () => {
    const ref = (datasetId: string, name: string): ComparisonRef => ({
      key: `${datasetId}::${name}`,
      datasetId,
      comparisonName: name,
      label: name,
      degCount: 10,
    });
    const thresholds = { padj: 0.05, logfc: 0.58 };

    /** Le client de l'application : une réponse en cache n'est jamais relue au montage. */
    function appLikeSetup() {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnMount: false, refetchOnWindowFocus: false } },
      });
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
      return { client, wrapper };
    }

    /** La réponse du serveur, numérotée : « 1 » avant le retraitement, « 2 » après. */
    let version: number;
    beforeEach(() => {
      version = 1;
      mockApi.post.mockImplementation(async (url: string) => {
        if (url === '/datasets/deg-1/logfc-scatter') {
          return { data: { dataset_id: 'deg-1', version } };
        }
        return { data: {} };
      });
    });

    const versionOf = (result: ContrastScatterResult | null) =>
      (result as unknown as { version: number } | null)?.version;

    async function reprocessUntilReady(wrapper: (props: { children: ReactNode }) => ReactNode) {
      const reprocess = renderHook(() => useReprocessDeg('deg-1', 'p1'), {
        wrapper: wrapper as never,
      });
      mockApi.get.mockResolvedValue(status(DatasetStatus.READY));
      await act(async () => {
        reprocess.result.current.start();
      });
      await poll();
      await act(async () => {});
    }

    const scatterCalls = () =>
      mockApi.post.mock.calls.filter(([url]) => url === '/datasets/deg-1/logfc-scatter');

    it('asks the server again and shows the new answer when Compare opens later', async () => {
      const { wrapper } = appLikeSetup();
      const open = () =>
        renderHook(
          () => useContrastScatter(ref('deg-1', 'KO_vs_WT'), ref('deg-2', 'HET_vs_WT'), thresholds),
          { wrapper }
        );

      // Compare, ouvert une première fois : la réponse « 1 » reste en cache.
      const before = open();
      await waitFor(() => expect(versionOf(before.result.current.result)).toBe(1));
      before.unmount();
      expect(scatterCalls()).toHaveLength(1);

      // Retour sur la page d'étude, où le retraitement finit : aucun nuage n'y est monté.
      version = 2;
      await reprocessUntilReady(wrapper);

      // Compare s'ouvre de nouveau : il ne montre pas « 1 ».
      const after = open();
      await waitFor(() => expect(versionOf(after.result.current.result)).toBe(2));
      expect(scatterCalls()).toHaveLength(2);
    });

    it('does not ask again for a contrast scatter that does not read the dataset', async () => {
      const { wrapper } = appLikeSetup();
      mockApi.post.mockImplementation(async (url: string) =>
        url === '/datasets/deg-2/logfc-scatter' ? { data: { version } } : { data: {} }
      );
      const open = () =>
        renderHook(
          () => useContrastScatter(ref('deg-2', 'A_vs_WT'), ref('deg-3', 'B_vs_WT'), thresholds),
          { wrapper }
        );
      const before = open();
      await waitFor(() => expect(versionOf(before.result.current.result)).toBe(1));
      before.unmount();

      version = 2;
      await reprocessUntilReady(wrapper);

      const after = open();
      await waitFor(() => expect(versionOf(after.result.current.result)).toBe(1));
      expect(mockApi.post.mock.calls.filter(([url]) => url === '/datasets/deg-2/logfc-scatter')).toHaveLength(1);
    });
  });

  it('says the regeneration failed when the dataset does', async () => {
    mockApi.get.mockResolvedValue(status(DatasetStatus.FAILED));
    const { result } = setup();
    await act(async () => {
      result.current.start();
    });
    await poll();
    expect(result.current.reprocessing).toBe(false);
    expect(result.current.error).toBe('Heatmap regeneration failed');
  });

  it('says it could not start when the request is refused', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockApi.post.mockRejectedValue(new Error('500'));
    const { result } = setup();
    await act(async () => {
      result.current.start();
    });
    expect(result.current.reprocessing).toBe(false);
    expect(result.current.error).toBe('Failed to start heatmap regeneration');
    expect(mockApi.get).not.toHaveBeenCalled();
  });

  it('gives up after ten minutes of polling', async () => {
    mockApi.get.mockResolvedValue(status(DatasetStatus.PROCESSING));
    const { result } = setup();
    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(120 * 5000);
    });
    expect(mockApi.get).toHaveBeenCalledTimes(120);
    expect(result.current.reprocessing).toBe(false);
    expect(result.current.error).toBe('Heatmap regeneration timed out after 10 minutes');
  });

  it('does not start a second reprocessing while one runs', async () => {
    mockApi.get.mockResolvedValue(status(DatasetStatus.PROCESSING));
    const { result } = setup();
    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      result.current.start();
    });
    expect(mockApi.post).toHaveBeenCalledTimes(1);
  });

  it('clears the last error when started again', async () => {
    mockApi.get.mockResolvedValueOnce(status(DatasetStatus.FAILED));
    const { result } = setup();
    await act(async () => {
      result.current.start();
    });
    await poll();
    expect(result.current.error).toBe('Heatmap regeneration failed');

    mockApi.get.mockResolvedValue(status(DatasetStatus.PROCESSING));
    await act(async () => {
      result.current.start();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.reprocessing).toBe(true);
  });

  it('stops polling when the page goes away', async () => {
    mockApi.get.mockResolvedValue(status(DatasetStatus.PROCESSING));
    const { result, unmount } = setup();
    await act(async () => {
      result.current.start();
    });
    unmount();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });
    expect(mockApi.get).not.toHaveBeenCalled();
  });

  it('does not start polling when the page went away while the request was on its way', async () => {
    let accept: (value: unknown) => void = () => {};
    mockApi.post.mockReturnValue(new Promise((resolve) => (accept = resolve)));
    mockApi.get.mockResolvedValue(status(DatasetStatus.PROCESSING));
    const { result, unmount } = setup();
    act(() => result.current.start());
    unmount();
    await act(async () => {
      accept({ data: {} });
      await jest.advanceTimersByTimeAsync(30_000);
    });
    expect(mockApi.get).not.toHaveBeenCalled();
  });
});
