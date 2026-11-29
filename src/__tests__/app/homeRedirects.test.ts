/**
 * `/projects` et `/comparisons` ne rendent plus rien : la liste des projets est devenue le tableau
 * des études de l'accueil, et la liste des comparaisons de toutes les études n'existe plus (⌘K
 * retrouve une comparaison). Des clients ont ces adresses en favori : elles mènent à l'accueil.
 *
 * `jest.setup.tsx` moque `next/navigation` sans exporter `redirect` : il est redéfini localement, et
 * lève comme le vrai pour que la page s'arrête là. Aucune session n'est lue ici : c'est `/dashboard`
 * qui garde l'entrée.
 */
import ProjectsPage from '@/app/projects/page';
import ComparisonsPage from '@/app/comparisons/page';
import { getSessionUser } from '@/utils/auth/server';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

jest.mock('@/utils/auth/server', () => ({ getSessionUser: jest.fn() }));

import { redirect } from 'next/navigation';

beforeEach(() => {
  jest.clearAllMocks();
});

describe.each([
  ['/projects', ProjectsPage],
  ['/comparisons', ComparisonsPage],
])('%s', (_path, Page) => {
  it('renvoie vers l’accueil', () => {
    expect(() => Page()).toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith('/dashboard');
  });

  it('ne lit pas la session : l’accueil a sa propre garde', () => {
    expect(() => Page()).toThrow('NEXT_REDIRECT');
    expect(getSessionUser).not.toHaveBeenCalled();
  });
});
