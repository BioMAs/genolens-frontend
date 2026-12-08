import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import fixtures from '../../../fixtures/phyto/phytoAddon.json';
import PhytoPreview, { FINDING_TEXT } from '@/components/cosmomics/phyto/PhytoPreview';
import { displayName, strengthOf } from '@/components/cosmomics/phyto/ClosestActives';
import { usePhytoAddon } from '@/hooks/usePhytoAddon';
import { reportTriggerErrorText } from '@/components/ComparisonReportButton';
import api from '@/utils/api';

const fixture = fixtures.state;

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));
jest.mock('@/hooks/usePhytoAddon', () => ({
  ...jest.requireActual('@/hooks/usePhytoAddon'),
  usePhytoAddon: jest.fn(),
}));
jest.mock('@/components/cosmomics/phyto/ProximityMap', () => ({
  __esModule: true,
  default: ({ url }: { url?: string }) => <div data-testid="proximity-map" data-url={url} />,
}));

const post = api.post as jest.Mock;

const mockState = (data: unknown) =>
  jest.mocked(usePhytoAddon).mockReturnValue({ data } as unknown as ReturnType<typeof usePhytoAddon>);

function renderPreview(onOpen = jest.fn(), enabled = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PhytoPreview datasetId="d" comparisonName="c" enabled={enabled} onOpen={onOpen} />
    </QueryClientProvider>,
  );
}

const rank = (reference: string, score: number, q: number, n = 30) => ({
  reference,
  class: 'OmicSkin natural active',
  source: 'Synthetic',
  species: 'human',
  score,
  q,
  n_genes_driving: n,
  omicskin_active: true,
});

function stateWith(positioning: Record<string, unknown>) {
  const payload = fixture.shown.payload;
  return {
    ...fixture,
    shown: {
      ...fixture.shown,
      payload: { ...payload, section_positioning: { ...payload.section_positioning, ...positioning } },
    },
    export_blockers: ['The INCI organisms have not been validated'],
  };
}

beforeEach(() => post.mockReset());

describe('PhytoPreview', () => {
  it('shows nothing for a comparison the add-on cannot read', () => {
    mockState({ configured: false, data_installed: true, can_start: false });
    const { container } = renderPreview();
    expect(container).toBeEmptyDOMElement();
    expect(post).not.toHaveBeenCalled();
  });

  it('computes a comparison without delivery by itself, once', async () => {
    mockState({ configured: false, data_installed: true, can_start: true });
    post.mockReturnValue(new Promise(() => {}));
    renderPreview();
    expect(await screen.findByText(FINDING_TEXT)).toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith('/datasets/d/comparisons/c/phyto-addon', {});
  });

  it('answers with the closest natural actives first, and nothing to validate', async () => {
    mockState(
      stateWith({
        // Listed by q, shown by closeness: quercetin (0.1) comes after Irinotecan (0.2).
        top_natural_actives_mimic: [
          rank('CALCITRIOL', 0.28, 6e-47, 111),
          rank('quercetin', 0.1, 9e-19),
          rank('Irinotecan', 0.2, 4e-18),
        ],
        top_natural_actives_reverse: [rank('Sulforaphane', -0.15, 1e-9)],
      }),
    );
    const onOpen = jest.fn();
    renderPreview(onOpen);
    const similar = screen.getByRole('list', { name: 'Similar effect' });
    expect(similar).toHaveTextContent('1. Calcitriol');
    expect(similar).toHaveTextContent('Very strong evidence');
    expect(similar).toHaveTextContent('111 genes move the same way');
    expect(similar).toHaveTextContent('2. Irinotecan');
    expect(similar).toHaveTextContent('3. quercetin');
    expect(screen.getByRole('list', { name: 'Opposite effect' })).toHaveTextContent('1. Sulforaphane');
    // No red review banner on the claims: the flag only matters for the dossier export.
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.queryByText(/endotoxin/)).not.toBeInTheDocument();
    // The dossier blockers belong to the export, not to the answer.
    expect(screen.queryByText('The INCI organisms have not been validated')).not.toBeInTheDocument();
    // The map is one click away.
    expect(screen.queryByTestId('proximity-map')).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Show the proximity map' }));
    expect(screen.getByTestId('proximity-map')).toHaveAttribute('data-url', fixture.shown.proximity_url);
    await user.click(screen.getByRole('button', { name: 'Claims, organisms and details' }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('says when no natural active is close', () => {
    mockState(stateWith({ top_natural_actives_mimic: [], top_natural_actives_reverse: [] }));
    renderPreview();
    expect(screen.getByText(/No natural active has a significantly similar signature/)).toBeInTheDocument();
  });

  it('is not fetched without the add-on', () => {
    mockState(undefined);
    renderPreview(jest.fn(), false);
    expect(usePhytoAddon).toHaveBeenLastCalledWith('d', 'c', false);
  });
});

describe('ClosestActives helpers', () => {
  it('reads upper-case references as names', () => {
    expect(displayName('PALMITIC ACID')).toBe('Palmitic acid');
    expect(displayName('Interferon beta-1a')).toBe('Interferon beta-1a');
    expect(displayName('LPS')).toBe('LPS');
  });

  it('puts the q value into words', () => {
    expect(strengthOf(1e-47)).toBe('Very strong');
    expect(strengthOf(1e-6)).toBe('Strong');
    expect(strengthOf(0.01)).toBe('Moderate');
  });
});

describe('reportTriggerErrorText', () => {
  it('shows what the server says blocks the dossier', () => {
    const err = { response: { status: 409, data: { detail: 'The editorial report cannot be exported yet: …' } } };
    expect(reportTriggerErrorText(err)).toBe('The editorial report cannot be exported yet: …');
  });

  it('falls back to a generic line', () => {
    expect(reportTriggerErrorText(new Error('Network Error'))).toMatch(/could not be started/);
  });
});
