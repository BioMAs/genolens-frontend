/**
 * `/projects/{id}/setup` rendait l'assistant en six écrans. La nouvelle analyse tient sur une page,
 * `/new` : l'ancienne adresse y renvoie (redirection serveur), l'étude pré-choisie par `?project=`,
 * et un `?rerun=` reçu suit le voyage.
 *
 * `jest.setup.tsx` moque `next/navigation` sans `redirect` : il est redéfini ici, et lève comme le
 * vrai pour que la page s'arrête là.
 */
import SetupPage from '@/app/projects/[id]/setup/page';

jest.mock('next/navigation', () => ({
  redirect: jest.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

import { redirect } from 'next/navigation';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('/projects/{id}/setup', () => {
  it('renvoie vers /new avec l’étude', async () => {
    await expect(
      SetupPage({ params: Promise.resolve({ id: 'p1' }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/new?project=p1');
  });

  it('encode l’identifiant comme une valeur de requête', async () => {
    // Next remet le segment encodé (`a%26b%3Dc`) ; reçu en clair, il mène au même endroit.
    await expect(
      SetupPage({ params: Promise.resolve({ id: 'a%26b%3Dc' }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenLastCalledWith('/new?project=a%26b%3Dc');

    await expect(
      SetupPage({ params: Promise.resolve({ id: 'a&b=c' }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenLastCalledWith('/new?project=a%26b%3Dc');
  });

  it('transmet ?rerun=', async () => {
    await expect(
      SetupPage({
        params: Promise.resolve({ id: 'p1' }),
        searchParams: Promise.resolve({ rerun: 'a&1' }),
      }),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/new?project=p1&rerun=a%261');
  });
});
