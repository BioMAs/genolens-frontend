/**
 * Le layout de `/projects/[id]` ne pose plus la barre du projet : la page d'étude remplace ses
 * onglets (lot 4), et la page qu'il enveloppe est rendue seule.
 */
import { render, screen } from '@testing-library/react';

const mockProjectNav = jest.fn(() => <nav data-testid="project-nav" />);
jest.mock('@/components/project/ProjectNav', () => ({
  __esModule: true,
  default: () => mockProjectNav(),
}));

import ProjectLayout from '@/app/projects/[id]/layout';

it('renders the page alone, without the project bar', async () => {
  const tree = await ProjectLayout({
    params: Promise.resolve({ id: 'p1' }),
    children: <main data-testid="page" />,
  });
  render(tree);

  expect(screen.getByTestId('page')).toBeInTheDocument();
  expect(screen.queryByTestId('project-nav')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(mockProjectNav).not.toHaveBeenCalled();
});
