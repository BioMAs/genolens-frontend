/**
 * The CosmOmics module offers two views once unlocked: the pathway nova (default) and the
 * phyto & positioning add-on.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import CosmOmicsPanel from '@/components/cosmomics/CosmOmicsPanel';

const mockProfile = jest.fn();
jest.mock('@/hooks/useUserProfile', () => ({ useUserProfile: () => mockProfile() }));
jest.mock('@/hooks/useCosmOmicsNova', () => ({
  useCosmOmicsNova: () => ({ data: undefined, isLoading: false, error: new Error('none') }),
}));
jest.mock('@/components/cosmomics/phyto/PhytoPanel', () => ({
  __esModule: true,
  default: ({ comparisonName }: { comparisonName: string }) => <div>phyto panel for {comparisonName}</div>,
}));

describe('CosmOmicsPanel tabs', () => {
  it('opens on the nova and switches to the phyto tab', () => {
    mockProfile.mockReturnValue({ data: { role: 'USER', has_cosmetics_module: true }, isLoading: false });
    render(<CosmOmicsPanel datasetId="ds-1" comparisonName="A_vs_B" />);
    const nova = screen.getByRole('button', { name: 'Pathway nova' });
    expect(nova).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('No CosmOmics results')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Phyto & positioning' }));
    expect(screen.getByText('phyto panel for A_vs_B')).toBeInTheDocument();
    expect(screen.queryByText('No CosmOmics results')).toBeNull();
  });

  it('shows no tab while the add-on is locked', () => {
    mockProfile.mockReturnValue({ data: { role: 'USER', has_cosmetics_module: false }, isLoading: false });
    render(<CosmOmicsPanel datasetId="ds-1" comparisonName="A_vs_B" />);
    expect(screen.getByText('CosmOmics is an add-on')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Phyto & positioning' })).toBeNull();
  });
});
