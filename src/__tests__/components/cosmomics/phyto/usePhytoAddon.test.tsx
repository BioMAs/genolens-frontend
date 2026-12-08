/**
 * Phyto add-on hooks on a mocked HTTP client: what is asserted is what would reach the server
 * (paths, bodies) and how a running computation is followed to its end.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/utils/api';
import {
  phytoAddonKey,
  phytoApiPath,
  useComputePhyto,
  usePhytoAddon,
  usePhytoResultStatus,
  useRecordPhytoReviewDecision,
  useValidatePhytoOrganisms,
} from '@/hooks/usePhytoAddon';
import type { PhytoConfigured, PhytoResultSummary } from '@/types/phyto';
import fixture from '../../../fixtures/phyto/phytoAddon.json';

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));

const get = api.get as jest.Mock;
const post = api.post as jest.Mock;
const put = api.put as jest.Mock;

const BASE = '/datasets/ds-1/comparisons/Active%20vs%20control/phyto-addon';
const STATE = fixture.state as unknown as PhytoConfigured;
const STATUS_URL = '/datasets/ds-1/comparisons/Active_vs_control/phyto-addon/results/r2';

function running(status: 'pending' | 'running' | 'done' | 'failed'): PhytoResultSummary {
  return { ...(STATE.current as PhytoResultSummary), id: 'r2', status, status_url: STATUS_URL };
}

function wrapper(client: QueryClient) {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return Wrapper;
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  put.mockReset();
});

describe('usePhytoAddon', () => {
  it('GETs the add-on state of the comparison, comparison name encoded', async () => {
    get.mockResolvedValue({ data: STATE });
    const { result } = renderHook(() => usePhytoAddon('ds-1', 'Active vs control', true), {
      wrapper: wrapper(newClient()),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledWith(BASE);
    expect(result.current.data).toEqual(STATE);
  });

  it('does not fetch while the add-on is locked', () => {
    renderHook(() => usePhytoAddon('ds-1', 'Active vs control', false), { wrapper: wrapper(newClient()) });
    expect(get).not.toHaveBeenCalled();
  });

  it('POSTs a recomputation and makes its answer the state', async () => {
    const client = newClient();
    const answered = { ...STATE, current: running('pending') };
    post.mockResolvedValue({ data: answered });
    const { result } = renderHook(() => useComputePhyto('ds-1', 'Active vs control'), { wrapper: wrapper(client) });
    const body = { organisms: ['Testus plantus'], claim_x: 'Soothing', claim_y: 'Anti-oxidant', n_top: 150 };
    await act(async () => {
      await result.current.mutateAsync(body);
    });
    expect(post).toHaveBeenCalledWith(BASE, body);
    expect(client.getQueryData(phytoAddonKey('ds-1', 'Active vs control'))).toEqual(answered);
  });

  it('validates the organisms and records the review decision on their own routes', async () => {
    post.mockResolvedValue({ data: STATE });
    put.mockResolvedValue({ data: STATE });
    const client = newClient();
    const validate = renderHook(() => useValidatePhytoOrganisms('ds-1', 'Active vs control'), {
      wrapper: wrapper(client),
    });
    const decide = renderHook(() => useRecordPhytoReviewDecision('ds-1', 'Active vs control'), {
      wrapper: wrapper(client),
    });
    await act(async () => {
      await validate.result.current.mutateAsync();
      await decide.result.current.mutateAsync('Accepted: the overlap is expected.');
    });
    expect(post).toHaveBeenCalledWith(`${BASE}/organisms/validate`);
    expect(put).toHaveBeenCalledWith(`${BASE}/review-decision`, { decision: 'Accepted: the overlap is expected.' });
  });
});

describe('usePhytoResultStatus', () => {
  it('polls the status URL while running, then fetches the state again once done', async () => {
    const done = { ...STATE, current: running('done') };
    let addonCalls = 0;
    let statusCalls = 0;
    get.mockImplementation((url: string) => {
      if (url === BASE) {
        addonCalls += 1;
        return Promise.resolve({ data: addonCalls === 1 ? { ...STATE, current: running('running') } : done });
      }
      if (url === STATUS_URL) {
        statusCalls += 1;
        return Promise.resolve({ data: running(statusCalls === 1 ? 'running' : 'done') });
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });

    const { result } = renderHook(
      () => {
        const state = usePhytoAddon('ds-1', 'Active vs control', true);
        const current = state.data?.configured ? state.data.current : null;
        return { state, live: usePhytoResultStatus('ds-1', 'Active vs control', current) };
      },
      { wrapper: wrapper(newClient()) },
    );

    await waitFor(() => expect(result.current.live?.status).toBe('running'));
    expect(statusCalls).toBe(1);
    // Second poll ~2 s later says done: the state is fetched again.
    await waitFor(() => expect(addonCalls).toBe(2), { timeout: 5000 });
    await waitFor(() => expect(result.current.live?.status).toBe('done'));
    expect(statusCalls).toBe(2);
    // Nothing is polled any more.
    await new Promise((r) => setTimeout(r, 50));
    expect(statusCalls).toBe(2);
  }, 10000);

  it('does not poll a result that is already done', async () => {
    const { result } = renderHook(
      () => usePhytoResultStatus('ds-1', 'Active vs control', STATE.current),
      { wrapper: wrapper(newClient()) },
    );
    expect(result.current?.status).toBe('done');
    expect(get).not.toHaveBeenCalled();
  });
});

describe('phytoApiPath', () => {
  it('keeps paths relative to the axios base and never doubles its prefix', () => {
    expect(phytoApiPath('/datasets/a/x.csv')).toBe('/datasets/a/x.csv');
    expect(phytoApiPath('datasets/a/x.csv')).toBe('/datasets/a/x.csv');
    expect(phytoApiPath('/api/v1/datasets/a/x.csv')).toBe('/datasets/a/x.csv');
  });
});
