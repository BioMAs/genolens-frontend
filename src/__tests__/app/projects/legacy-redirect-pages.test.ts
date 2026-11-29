/**
 * Les quatre anciennes pages de projet ne rendent plus rien : ce sont des
 * `redirect()` serveur, et la cible vient du helper `legacyProjectRedirect`
 * (une seule table de correspondance).
 *
 * `jest.setup.tsx` moque `next/navigation` sans exporter `redirect` : il est
 * redefini localement, et leve comme le vrai pour que la page s'arrete la.
 * Les composants que ces pages rendaient existent toujours (le lot 7 les
 * retire) ; ils ne sont plus atteints par ces routes.
 */
import AnalysesPage from '@/app/projects/[id]/analyses/page';
import AnalysisResultsPage from '@/app/projects/[id]/analyses/[analysisId]/page';
import MultiComparisonPage from '@/app/projects/[id]/multi-comparison/page';
import ContrastScatterPage from '@/app/projects/[id]/contrast-scatter/page';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

import { redirect } from 'next/navigation';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('anciennes pages de projet', () => {
  it('/analyses renvoie vers l’etude', async () => {
    await expect(AnalysesPage({ params: Promise.resolve({ id: 'p1' }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(redirect).toHaveBeenCalledWith('/projects/p1');
  });

  it('/analyses/{analysisId} renvoie vers l’etude', async () => {
    await expect(
      AnalysisResultsPage({ params: Promise.resolve({ id: 'p1', analysisId: 'a1' }) }),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/projects/p1');
  });

  it('/multi-comparison renvoie vers la page de comparaison', async () => {
    await expect(MultiComparisonPage({ params: Promise.resolve({ id: 'p1' }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(redirect).toHaveBeenCalledWith('/projects/p1/compare');
  });

  it('/contrast-scatter renvoie vers la page de comparaison', async () => {
    await expect(ContrastScatterPage({ params: Promise.resolve({ id: 'p1' }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(redirect).toHaveBeenCalledWith('/projects/p1/compare');
  });

  it('l’identifiant du projet est repris tel que recu', async () => {
    await expect(AnalysesPage({ params: Promise.resolve({ id: 'a%20b' }) })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(redirect).toHaveBeenLastCalledWith('/projects/a%20b');

    await expect(
      MultiComparisonPage({ params: Promise.resolve({ id: 'a%20b' }) }),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenLastCalledWith('/projects/a%20b/compare');
  });
});
