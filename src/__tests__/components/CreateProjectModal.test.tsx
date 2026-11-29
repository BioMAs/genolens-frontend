/**
 * Créer un projet depuis la fenêtre : une fois créé, on part droit vers la nouvelle analyse
 * (`/new?project=<id>`), sans passer par l'ancienne adresse `/setup`, qui n'est plus qu'une
 * redirection.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CreateProjectModal from '@/components/CreateProjectModal';
import api from '@/utils/api';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/projects',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

jest.mock('@/utils/api');
const mockApi = api as jest.Mocked<typeof api>;

beforeEach(() => {
  jest.clearAllMocks();
});

it('opens the new analysis page of the created study', async () => {
  mockApi.post.mockResolvedValue({ data: { id: 'p 9' } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CreateProjectModal isOpen onClose={jest.fn()} />
    </QueryClientProvider>
  );

  fireEvent.change(screen.getByLabelText('Project Name'), { target: { value: 'Liver time course' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Project' }));

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/new?project=p%209'));
  expect(mockApi.post).toHaveBeenCalledWith('/projects/', {
    name: 'Liver time course',
    description: '',
  });
});
