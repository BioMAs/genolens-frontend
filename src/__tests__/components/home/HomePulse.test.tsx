/**
 * Le pouls du compte, en tête de l'accueil : la phrase du mois et les quatre chiffres.
 *
 * jsdom n'a pas `matchMedia` : `prefersMotion` y répond non, donc les chiffres sont à leur valeur
 * finale dès le premier rendu. Ce sont ces valeurs qu'on vérifie, pas l'animation.
 */
import { render, screen, within } from '@testing-library/react';
import HomePulse from '@/components/home/HomePulse';
import { useQuotas, type QuotaSlice, type QuotaState } from '@/hooks/useQuotas';
import type { ProjectDashboardStats } from '@/types/project-stats';

jest.mock('@/hooks/useQuotas', () => ({
  ...jest.requireActual('@/hooks/useQuotas'),
  useQuotas: jest.fn(),
}));
jest.mock('@/hooks/useUserProfile', () => ({
  useUserProfile: () => ({ data: { full_name: 'Ada Lovelace' } }),
}));

const mockQuotas = useQuotas as jest.MockedFunction<typeof useQuotas>;

const slice = (used: number, max: number | null): QuotaSlice => ({
  used,
  max,
  remaining: max === null ? null : Math.max(0, max - used),
  unlimited: max === null,
});

function quotas(over: Partial<QuotaState> = {}): QuotaState {
  return {
    analyses: slice(3, 10),
    projects: slice(2, 5),
    ai: { credits: 12, unlimited: false, max: 20 },
    maxDatasetsPerProject: null,
    resetsOn: new Date(2026, 11, 1),
    isDemo: false,
    tone: 'ok',
    isLoading: false,
    hasProfile: true,
    isError: false,
    ...over,
  };
}

const stats = (comparisons: number, run: number) =>
  ({
    total_comparisons: comparisons,
    activity_last_7_days: { analyses_run: run },
  }) as unknown as ProjectDashboardStats;

const cell = (label: string) => screen.getByText(label).closest('div') as HTMLElement;

function renderPulse(statsMap: Record<string, ProjectDashboardStats> = {}, statsLoading = false) {
  return render(<HomePulse statsMap={statsMap} statsLoading={statsLoading} />);
}

describe('HomePulse', () => {
  it('greets by first name and says how many analyses are left', () => {
    mockQuotas.mockReturnValue(quotas());
    renderPulse();

    expect(screen.getByText('Welcome back, Ada.')).toBeInTheDocument();
    expect(screen.getByText('You have 7 analyses left this month.')).toBeInTheDocument();
    const analyses = cell('Analyses this month');
    expect(within(analyses).getByText('left')).toBeInTheDocument();
    expect(within(analyses).getAllByText('7').length).toBeGreaterThan(0);
    expect(within(analyses).getByText('3 of 10 used, back on 1 December')).toBeInTheDocument();
  });

  it('shows AI readings left and the studies against the plan', () => {
    mockQuotas.mockReturnValue(quotas());
    renderPulse();

    expect(within(cell('AI readings')).getByText('8 of 20 used')).toBeInTheDocument();
    const studies = cell('Studies');
    expect(within(studies).getByText('of 5')).toBeInTheDocument();
    expect(within(studies).getByText('3 more studies you can create')).toBeInTheDocument();
  });

  it('adds up the comparisons and the analyses of the last 7 days', () => {
    mockQuotas.mockReturnValue(quotas());
    renderPulse({ p1: stats(3, 1), p2: stats(4, 2) });

    const comparisons = cell('Comparisons ready');
    expect(within(comparisons).getAllByText('7').length).toBeGreaterThan(0);
    expect(within(comparisons).getByText('3 analyses run in the last 7 days')).toBeInTheDocument();
  });

  it('warns when few analyses are left', () => {
    mockQuotas.mockReturnValue(quotas({ analyses: slice(9, 10), tone: 'low' }));
    renderPulse();
    expect(screen.getByText('Only 1 analysis left until 1 December.')).toBeInTheDocument();
  });

  it('says when every analysis is used, with the way out', () => {
    mockQuotas.mockReturnValue(quotas({ analyses: slice(10, 10), tone: 'exhausted' }));
    renderPulse();

    expect(
      screen.getByText('You have used all 10 analyses this month. They come back on 1 December.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing');
  });

  it('never promises a reset date to a demo account', () => {
    mockQuotas.mockReturnValue(quotas({ isDemo: true }));
    renderPulse();
    expect(within(cell('Analyses this month')).getByText('3 of 10 used in your demo')).toBeInTheDocument();
    expect(screen.queryByText(/December/)).not.toBeInTheDocument();
  });

  it('reads an unlimited plan as unlimited, without a gauge to fill', () => {
    mockQuotas.mockReturnValue(
      quotas({ analyses: slice(4, null), projects: slice(2, null), ai: { credits: null, unlimited: true } })
    );
    renderPulse();

    expect(screen.getByText('4 analyses run this month, and no cap on your plan.')).toBeInTheDocument();
    expect(within(cell('AI readings')).getByText('Unlimited')).toBeInTheDocument();
    expect(within(cell('Studies')).getByText('No cap on studies')).toBeInTheDocument();
  });

  it('says AI is not included when the plan has none', () => {
    mockQuotas.mockReturnValue(quotas({ ai: { credits: 0, unlimited: false } }));
    renderPulse();
    expect(within(cell('AI readings')).getByText('Not included')).toBeInTheDocument();
  });

  it('writes no figure before the profile has arrived', () => {
    mockQuotas.mockReturnValue(quotas({ hasProfile: false }));
    renderPulse({}, true);

    expect(screen.getByText('Welcome back, Ada.')).toBeInTheDocument();
    expect(screen.queryByText(/analyses left/)).not.toBeInTheDocument();
    expect(within(cell('Analyses this month')).getByText('—')).toBeInTheDocument();
    expect(within(cell('Comparisons ready')).getByText('—')).toBeInTheDocument();
  });
});
