/**
 * `formatMinReps` : ce que l'écran de l'étude dit de l'exigence en échantillons, selon que
 * l'analyse l'a résolue depuis `auto`, l'a reçue fixe, ou n'en porte aucune.
 */
import { formatMinReps } from '@/utils/formatters';

describe('formatMinReps', () => {
  it('reads a run resolved from auto', () => {
    expect(formatMinReps(3, 'auto')).toBe('3 (auto: smallest compared group)');
  });

  it('reads params that were never resolved', () => {
    expect(formatMinReps('auto')).toBe('Auto (smallest compared group)');
  });

  it('reads a fixed number, and the old default when absent', () => {
    expect(formatMinReps(4, 'fixed')).toBe('4');
    expect(formatMinReps(undefined)).toBe('2');
  });
});
