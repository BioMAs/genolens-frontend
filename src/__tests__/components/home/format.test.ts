/**
 * Les formats partages par l'accueil : une date relative, et le titre d'une
 * comparaison.
 */
import { comparisonTitle, formatRelative } from '@/components/home/format';

describe('format helpers', () => {
  const now = new Date('2026-10-11T12:00:00Z');

  it('says how long ago, coarsening with age', () => {
    expect(formatRelative('2026-10-11T11:59:40Z', now)).toBe('just now');
    expect(formatRelative('2026-10-11T11:48:00Z', now)).toBe('12m ago');
    expect(formatRelative('2026-10-11T09:00:00Z', now)).toBe('3h ago');
    expect(formatRelative('2026-10-10T08:00:00Z', now)).toBe('Yesterday');
    expect(formatRelative('2026-10-06T12:00:00Z', now)).toBe('5d ago');
    expect(formatRelative('2026-09-02T12:00:00Z', now)).toBe('Sep 2');
  });

  it('renders a missing or broken date as a dash', () => {
    expect(formatRelative(null, now)).toBe('—');
    expect(formatRelative('not a date', now)).toBe('—');
  });

  it('turns a contrast name into a title', () => {
    expect(comparisonTitle('Treated_vs_Control')).toBe('Treated vs Control');
    expect(comparisonTitle('UVB_24h_vs_Sham')).toBe('UVB 24h vs Sham');
    expect(comparisonTitle('KO vs WT')).toBe('KO vs WT');
  });
});
