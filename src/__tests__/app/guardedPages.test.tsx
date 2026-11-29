/**
 * L'accueil (`/dashboard`) renvoie un visiteur sans session vers la page de
 * connexion, avant de rendre quoi que ce soit. `/projects` et `/comparisons`
 * n'ont plus de page : ils renvoient vers l'accueil (voir `homeRedirects.test`),
 * qui porte la garde.
 *
 * La garde lit le jeton d'acces par `getSessionUser` (verification locale, sans
 * appel a l'API) : une page qui ne montre rien du profil n'a pas besoin du
 * profil. La vue est simulee : c'est un composant client.
 */
import DashboardPage from '@/app/dashboard/page';
import { getSessionUser } from '@/utils/auth/server';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

jest.mock('@/utils/auth/server', () => ({ getSessionUser: jest.fn() }));

jest.mock('@/components/home/HomePage', () => ({ __esModule: true, default: () => null }));

import { redirect } from 'next/navigation';
import HomePage from '@/components/home/HomePage';

const session = getSessionUser as jest.MockedFunction<typeof getSessionUser>;

describe('/dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('redirects an anonymous visitor to the landing page', async () => {
    session.mockResolvedValue(null);

    await expect(DashboardPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/');
  });

  it('renders the home page for a signed-in user', async () => {
    session.mockResolvedValue({ sub: 'u1', sid: 's1', amr: ['pwd', 'otp'] });

    const page = (await DashboardPage()) as { type: unknown };
    expect(page.type).toBe(HomePage);
    expect(redirect).not.toHaveBeenCalled();
  });
});
