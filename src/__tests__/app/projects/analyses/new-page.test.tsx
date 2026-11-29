/**
 * `/projects/[id]/analyses/new` used to render a launcher that posted to
 * `POST /analyses/upload`, an endpoint the backend never had, then forwarded to
 * the setup wizard. The new analysis now lives on one page, `/new`: the route
 * only forwards old links and bookmarks there, with the study pre-selected.
 */
jest.mock('next/navigation', () => ({
  redirect: jest.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

import NewAnalysisPage from '@/app/projects/[id]/analyses/new/page';
import { redirect } from 'next/navigation';

beforeEach(() => {
  jest.clearAllMocks();
});

it('redirects to the new analysis page with the same study', async () => {
  await expect(
    NewAnalysisPage({ params: Promise.resolve({ id: 'p1' }), searchParams: Promise.resolve({}) }),
  ).rejects.toThrow('NEXT_REDIRECT');
  expect(redirect).toHaveBeenCalledWith('/new?project=p1');
});

it('encodes the study id as a query value', async () => {
  // Next hands the segment over percent-encoded (`a%26b`); a raw `a&b` lands on the same target.
  await expect(
    NewAnalysisPage({ params: Promise.resolve({ id: 'a%26b' }), searchParams: Promise.resolve({}) }),
  ).rejects.toThrow('NEXT_REDIRECT');
  expect(redirect).toHaveBeenLastCalledWith('/new?project=a%26b');

  await expect(
    NewAnalysisPage({ params: Promise.resolve({ id: 'a&b' }), searchParams: Promise.resolve({}) }),
  ).rejects.toThrow('NEXT_REDIRECT');
  expect(redirect).toHaveBeenLastCalledWith('/new?project=a%26b');
});

it('forwards ?rerun=', async () => {
  await expect(
    NewAnalysisPage({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({ rerun: 'a1' }),
    }),
  ).rejects.toThrow('NEXT_REDIRECT');
  expect(redirect).toHaveBeenCalledWith('/new?project=p1&rerun=a1');
});
