import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixtures from '../../../fixtures/phyto/phytoAddon.json';

const fixture = fixtures.state;
import PhytoPreview from '@/components/cosmomics/phyto/PhytoPreview';
import { usePhytoAddon } from '@/hooks/usePhytoAddon';
import { reportTriggerErrorText } from '@/components/ComparisonReportButton';

jest.mock('@/hooks/usePhytoAddon', () => ({
  ...jest.requireActual('@/hooks/usePhytoAddon'),
  usePhytoAddon: jest.fn(),
}));
jest.mock('@/components/cosmomics/phyto/ProximityMap', () => ({
  __esModule: true,
  default: ({ url }: { url?: string }) => <div data-testid="proximity-map" data-url={url} />,
}));

const mockState = (data: unknown) =>
  jest.mocked(usePhytoAddon).mockReturnValue({ data } as unknown as ReturnType<typeof usePhytoAddon>);

describe('PhytoPreview', () => {
  it('shows nothing for a comparison without a delivered add-on', () => {
    mockState({ configured: false, data_installed: true });
    const { container } = render(<PhytoPreview datasetId="d" comparisonName="c" enabled onOpen={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows Figure A, the closest natural actives, the flag and the export blockers', async () => {
    const natural = { reference: 'Syntholide', class: 'OmicSkin natural active', source: 'Synthetic', species: 'human', score: 0.05, q: 6e-8, n_genes_driving: 30, omicskin_active: true };
    const payload = fixture.shown.payload;
    const state = {
      ...fixture,
      shown: {
        ...fixture.shown,
        payload: { ...payload, section_positioning: { ...payload.section_positioning, top_natural_actives_mimic: [natural] } },
      },
      export_blockers: ['The INCI organisms have not been validated'],
    };
    mockState(state);
    const onOpen = jest.fn();
    render(<PhytoPreview datasetId="d" comparisonName="c" enabled onOpen={onOpen} />);
    expect(screen.getByTestId('proximity-map')).toHaveAttribute('data-url', fixture.shown.proximity_url);
    expect(screen.getByText(/Closest natural actives:/)).toHaveTextContent('Syntholide (q 6e-8)');
    expect(screen.getByText('The INCI organisms have not been validated')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open phyto & positioning' }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('is not fetched without the add-on', () => {
    mockState(undefined);
    render(<PhytoPreview datasetId="d" comparisonName="c" enabled={false} onOpen={jest.fn()} />);
    expect(usePhytoAddon).toHaveBeenLastCalledWith('d', 'c', false);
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
