/**
 * La coquille authentifiee, une fois la sidebar remplacee par la barre du haut.
 *
 *   ┌────────────────────────────────────────────────────┐
 *   │ TopNav (sticky, 64px) — marque, fil d'Ariane,      │
 *   │ recherche, New analysis, aide, compte              │
 *   ├────────────────────────────────────────────────────┤
 *   │ main.app-content                                   │
 *   │   {children}        ← plus de fil d'Ariane ici     │
 *   └────────────────────────────────────────────────────┘
 *
 * `AppShell` est un composant SERVEUR : on le rend ici tel quel, ses enfants
 * clients (TopNav, PageBreadcrumb) etant les vrais.
 */
import { render, screen, within, fireEvent } from '@testing-library/react';
import { PageHeader } from '@/components/ui/page-header';
import { BreadcrumbProvider } from '@/contexts/BreadcrumbContext';

jest.mock('next/navigation', () => ({
  usePathname: () => '/docs/gsea',
}));
jest.mock('@/contexts/TourContext', () => ({
  useTour: () => ({ restartCurrentTour: jest.fn(), currentTourId: null }),
}));
jest.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: jest.fn() }),
}));
jest.mock('@/components/QuotaDisplay', () => ({
  __esModule: true,
  default: () => null,
}));

import AppShell from '@/components/AppShell';

const USER = { id: 'u1', email: 'lea@scilicium.com' } as never;

function renderShell(userRole: string | null = null) {
  return render(
    <AppShell user={USER} userRole={userRole}>
      <h1>Page title</h1>
    </AppShell>,
  );
}

describe('AppShell', () => {
  it('stacks the top bar over the content, and nothing else', () => {
    const { container } = renderShell();
    const shell = container.querySelector('.app-shell') as HTMLElement;

    expect(Array.from(shell.children).map((el) => el.tagName)).toEqual(['HEADER', 'MAIN']);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(shell.querySelector('.app-sidebar, .app-main, .app-topbar')).toBeNull();
  });

  it('mounts the top bar without destinations: the brand and one New analysis', () => {
    renderShell();
    const bar = screen.getByRole('banner');
    expect(within(bar).queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(within(bar).getByRole('link', { name: 'GenoLens home' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getAllByRole('link', { name: 'New analysis' })).toHaveLength(1);
  });

  it('shows the breadcrumb in the top bar, and the content opens on the page itself', () => {
    renderShell();
    const bar = screen.getByRole('banner');
    const main = screen.getByRole('main');

    expect(within(bar).getByRole('navigation', { name: /breadcrumb/i })).toBeInTheDocument();
    expect(within(main).queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument();
    expect(main.firstElementChild).toBe(screen.getByRole('heading', { level: 1, name: 'Page title' }));
  });

  it('puts the account banners first in the content, then the page', () => {
    render(
      <AppShell user={USER} userRole={null} banners={<div role="alert">Demo account</div>}>
        <h1>Page title</h1>
      </AppShell>,
    );
    const [first, second] = Array.from(screen.getByRole('main').children) as HTMLElement[];
    expect(first).toBe(screen.getByRole('alert'));
    expect(second).toBe(screen.getByRole('heading', { level: 1, name: 'Page title' }));
  });

  /**
   * Un fil d'Ariane, un seul. Les pages declarent le leur par `PageHeader`
   * (`crumbs`), qui ne le dessine pas : il l'enrichit dans le contexte, et la
   * barre le lit. Si une page — ou la coquille — en dessinait un second, la
   * meme piste s'afficherait deux fois, a deux endroits.
   */
  it('renders ONE breadcrumb trail when the page declares its own crumbs', () => {
    render(
      <BreadcrumbProvider>
        <AppShell user={USER} userRole={null}>
          <PageHeader
            title="Documentation"
            crumbs={[{ label: 'Documentation', href: '/docs' }, { label: 'Gene set enrichment' }]}
          />
        </AppShell>
      </BreadcrumbProvider>,
    );
    const trails = screen.getAllByRole('navigation', { name: /breadcrumb/i });
    expect(trails).toHaveLength(1);
    // La barre du haut, et non le contenu : `PageHeader` rend aussi un <header>.
    const bar = document.querySelector('.app-shell > header') as HTMLElement;
    expect(bar).toContainElement(trails[0]);
    expect(screen.getByRole('main')).not.toContainElement(trails[0]);
    expect(within(trails[0]).getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual([
      'Documentation',
      'Gene set enrichment',
    ]);
  });

  it('hands the user role down to the account menu', () => {
    renderShell('admin');
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });
});
