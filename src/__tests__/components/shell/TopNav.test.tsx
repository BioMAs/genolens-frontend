/**
 * La barre du haut n'a plus de destinations.
 *
 * Elle garde cinq choses : la marque, le fil d'Ariane, la recherche ⌘K, le
 * bouton « New analysis » et le compte (avec l'aide et le solde IA). Plus de
 * Home / Projects / Tools : la page d'accueil est la marque, les etudes sont
 * dans ses lignes, et les outils sont dans la palette ⌘K.
 *
 * Deux assertions portent tout : AUCUN lien de destination, et UN SEUL
 * « New analysis » (le tiroir sous 60rem est dans le DOM a toutes les largeurs —
 * s'il en portait un aussi, un lecteur d'ecran en trouverait deux).
 */
import { render, screen, within, fireEvent } from '@testing-library/react';
import React from 'react';

let mockPathname = '/dashboard';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

jest.mock('@/contexts/TourContext', () => ({
  useTour: () => ({
    restartCurrentTour: jest.fn(),
    currentTourId: 'dashboard',
  }),
}));

jest.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: jest.fn() }),
}));

jest.mock('@/components/QuotaDisplay', () => ({
  __esModule: true,
  default: () => <div data-testid="quota" />,
}));

import TopNav from '@/components/shell/TopNav';
import { BreadcrumbProvider, useSetBreadcrumb } from '@/contexts/BreadcrumbContext';
import type { Crumb } from '@/lib/navigation/breadcrumbs';

const USER = { email: 'lea@scilicium.com' } as never;

function renderAt(pathname: string, userRole: string | null = null) {
  mockPathname = pathname;
  return render(<TopNav user={USER} userRole={userRole} />);
}

/** Ce que fait `PageHeader` : declarer le fil d'Ariane de la page, avec le vrai nom de l'objet. */
function DeclaresCrumbs({ crumbs }: { crumbs: Crumb[] }) {
  useSetBreadcrumb(crumbs);
  return null;
}

const bar = () => screen.getByRole('banner');
const breadcrumb = () => within(bar()).getByRole('navigation', { name: /breadcrumb/i });
const trail = () =>
  within(breadcrumb())
    .getAllByRole('listitem')
    .map((li) => li.textContent?.trim() ?? '');

beforeEach(() => {
  mockPathname = '/dashboard';
});

describe('TopNav — sans destinations', () => {
  it('ne porte ni Home, ni Projects, ni Tools, et plus de navigation « Main »', () => {
    renderAt('/dashboard');
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    for (const name of ['Home', 'Projects', 'Tools']) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('ne garde, hors fil d’Ariane et tiroir, que deux liens : la marque et « New analysis »', () => {
    // Sur un outil, « Tools » est une miette (elle ramene a /tools) : c'est un
    // repere de chemin, pas une destination de la barre. On ecarte donc le fil.
    renderAt('/tools/power-analysis');
    const links = within(bar())
      .getAllByRole('link')
      .filter((l) => !l.closest('nav[aria-label="Breadcrumb"]') && !l.closest('.app-drawer'));
    expect(links.map((l) => l.getAttribute('aria-label') ?? l.textContent)).toEqual([
      'GenoLens home',
      'New analysis',
    ]);
  });

  it('ne porte plus l’ancre de visite « nav-workspace »', () => {
    renderAt('/dashboard');
    expect(document.querySelector('[data-tour="nav-workspace"]')).toBeNull();
  });

  it('montre la marque comme un lien vers l’accueil, avec la loupe transparente et sans carre blanc', () => {
    renderAt('/projects');
    const brand = screen.getByRole('link', { name: 'GenoLens home' });
    expect(brand).toHaveAttribute('href', '/dashboard');
    expect(brand).toHaveTextContent('GenoLens');
    const img = brand.querySelector('img');
    expect(img).not.toBeNull();
    // logo.png a un fond blanc opaque : seul genolensLoupe.png est transparent.
    expect(decodeURIComponent(img?.getAttribute('src') ?? '')).toContain('genolensLoupe.png');
    expect(img?.getAttribute('src') ?? '').not.toContain('logo.png');
  });
});

describe('TopNav — « New analysis »', () => {
  const newAnalysis = () => screen.getAllByRole('link', { name: 'New analysis' });

  it('est unique, y compris avec le tiroir (qui est dans le DOM a toutes les largeurs)', () => {
    renderAt('/dashboard');
    expect(newAnalysis()).toHaveLength(1);
    expect(screen.getAllByText('New analysis')).toHaveLength(1);
  });

  it('mene a /new', () => {
    renderAt('/projects/abc');
    expect(newAnalysis()[0]).toHaveAttribute('href', '/new');
  });

  it('est l’action primaire de la barre : l’aplat prune, a la hauteur de controle de 36px', () => {
    renderAt('/dashboard');
    const [link] = newAnalysis();
    // `bg-accent` est la prune (`--sl-purple` = `--gl-plum`) : le meme aplat que tous les boutons primaires.
    expect(link).toHaveClass('bg-accent', 'text-on-accent', 'h-9');
    // Sa zone de clic va a 44px sans grossir le bouton.
    expect(link.className).toMatch(/after:-inset-1\b/);
  });

  it('garde son nom accessible quand le libelle est masque sous 60rem', () => {
    renderAt('/dashboard');
    const [link] = newAnalysis();
    // `sr-only` et non `hidden` : `display:none` retirerait aussi le nom accessible du lien.
    const label = within(link).getByText('New analysis');
    expect(label).toHaveClass('sr-only');
    expect(label.className).toMatch(/min-\[60rem\]:not-sr-only/);
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('signale la page courante sur /new, et nulle part ailleurs', () => {
    const { unmount } = renderAt('/new');
    expect(newAnalysis()[0]).toHaveAttribute('aria-current', 'page');
    unmount();

    renderAt('/dashboard');
    expect(newAnalysis()[0]).not.toHaveAttribute('aria-current');
  });
});

describe('TopNav — le fil d’Ariane est dans la barre', () => {
  it('situe la route courante, dans la barre et non plus dans le contenu', () => {
    renderAt('/tools/power-analysis');
    expect(trail()).toEqual(['Tools', 'Power Analysis']);
    expect(within(breadcrumb()).getByRole('link', { name: 'Tools' })).toHaveAttribute('href', '/tools');
  });

  it('reprend le vrai nom de l’objet que la page declare', () => {
    mockPathname = '/projects/p1';
    render(
      <BreadcrumbProvider>
        <DeclaresCrumbs crumbs={[{ label: 'Projects', href: '/projects' }, { label: 'Skin atlas' }]} />
        <TopNav user={USER} />
      </BreadcrumbProvider>,
    );
    expect(trail()).toEqual(['Projects', 'Skin atlas']);
  });

  it('n’est qu’UN fil : un seul repere « Breadcrumb » dans toute la coquille', () => {
    renderAt('/projects/p1/compare');
    expect(screen.getAllByRole('navigation', { name: /breadcrumb/i })).toHaveLength(1);
  });

  it('quitte l’ecran sous 60rem, ou la barre n’a pas la place : la marque, ⌘K, « New analysis » et le compte restent', () => {
    renderAt('/projects/p1/compare');
    const wrapper = breadcrumb().parentElement as HTMLElement;
    expect(wrapper).toHaveClass('hidden', 'min-[60rem]:block');
    // Il peut se raccourcir (miettes tronquees) : il ne doit jamais pousser la barre sur deux lignes.
    expect(wrapper).toHaveClass('min-w-0');
  });
});

describe('TopNav', () => {
  it('mounts the search pill, the help menu, the quota and the account menu', () => {
    renderAt('/dashboard');
    expect(
      screen.getByRole('button', { name: 'Search genes, projects, comparisons' }),
    ).toBeInTheDocument();
    // Le menu d'aide a pris la place du bouton qui rejouait la visite : c'est
    // lui qui porte l'ancre que la visite du tableau de bord vise.
    expect(screen.getByRole('button', { name: 'Help' })).toHaveAttribute('data-tour', 'help-button');
    expect(screen.queryByRole('button', { name: 'Replay the guide' })).not.toBeInTheDocument();
    // Le solde IA est dans la barre (des 40rem) ET dans le tiroir (en dessous) :
    // le CSS n'en montre qu'un a la fois.
    const inBar = screen.getAllByTestId('quota').filter((q) => !q.closest('.app-drawer'));
    expect(inBar).toHaveLength(1);
    expect(screen.getByRole('button', { name: /account menu/i })).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('porte l’ancre « search » que la visite vise, sur l’enveloppe de la pastille ⌘K', () => {
    renderAt('/dashboard');
    const anchor = document.querySelector('[data-tour="search"]') as HTMLElement;
    expect(anchor).not.toBeNull();
    expect(
      within(anchor).getByRole('button', { name: 'Search genes, projects, comparisons' }),
    ).toBeInTheDocument();
  });

  it('opens the help menu on the tour and the documentation', () => {
    renderAt('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByRole('menuitem', { name: 'Take the tour' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Documentation' })).toHaveAttribute('href', '/docs');
  });

  it('gives the account menu the role, so an admin gets the Admin entry', () => {
    const { unmount } = renderAt('/dashboard', 'admin');
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    unmount();

    renderAt('/dashboard', 'user');
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('sets the wordmark on the title step of the type scale', () => {
    renderAt('/dashboard');
    const wordmark = screen.getByText('GenoLens', { selector: 'span' });
    expect(wordmark).toHaveClass('text-title');
  });

  it('is sticky, one row of the bar height, and never wraps onto a second row', () => {
    renderAt('/dashboard');
    expect(bar()).toHaveClass('sticky', 'top-0', 'z-40');
    // La hauteur vient du jeton, portee par la barre ET non par sa ligne
    // interieure (bordure comprise : 64px, pas 65) : `--sticky-top` (ou colle le
    // contenu) lui est egal, donc une barre qui passerait sur deux lignes ou
    // gagnerait un pixel decalerait tout.
    expect(bar()).toHaveClass('h-[var(--topbar-height)]');
    const row = bar().firstElementChild as HTMLElement;
    expect(row).toHaveClass('h-full');
    expect(row).not.toHaveClass('flex-wrap');
  });

  it('is the page banner landmark', () => {
    renderAt('/dashboard');
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });
});

/**
 * Sous 60rem l'aide quitte la barre pour le tiroir que `MobileNavToggle` ouvre ;
 * le fil d'Ariane, lui, se retire. Le tiroir n'a plus de destinations : sur un
 * telephone la barre garde la marque, ⌘K, « New analysis » et le compte, et le
 * tiroir ne porte que l'aide (la visite, la documentation) et le solde IA.
 *
 * jsdom n'applique pas le CSS : les deux versions sont dans le DOM, et c'est le
 * CSS (`min-[60rem]:` / `.app-drawer`) qui montre l'une ou l'autre. Ces tests
 * verifient donc le CONTENU du tiroir et son ouverture, pas sa visibilite.
 */
describe('TopNav — the drawer below 60rem', () => {
  const toggle = () => screen.getByRole('button', { name: /open navigation|close navigation/i });
  const drawer = () => screen.getByRole('navigation', { name: 'Menu' });
  const panel = () => drawer().closest('.app-drawer') as HTMLElement;

  it('n’a ni Home, ni Projects, ni Tools : plus de destinations dans le tiroir', () => {
    renderAt('/projects/abc');
    for (const name of ['Home', 'Projects', 'Tools']) {
      expect(within(panel()).queryByRole('link', { name })).not.toBeInTheDocument();
    }
    // Il ne reste que la documentation, dans le groupe d'aide.
    expect(within(panel()).getAllByRole('link').map((l) => l.textContent)).toEqual(['Documentation']);
  });

  it('ne repete pas « New analysis » ni le fil d’Ariane : la barre les porte, une seule fois', () => {
    renderAt('/projects/abc');
    expect(within(panel()).queryByRole('link', { name: 'New analysis' })).not.toBeInTheDocument();
    expect(within(panel()).queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument();
  });

  it('nomme son repere « Menu », seul repere de navigation de la barre avec le fil d’Ariane', () => {
    renderAt('/dashboard');
    const names = screen.getAllByRole('navigation').map((n) => n.getAttribute('aria-label'));
    expect(names.sort()).toEqual(['Breadcrumb', 'Menu']);
  });

  it('carries the help entries: the tour, then the documentation', () => {
    renderAt('/dashboard');
    expect(within(panel()).getByRole('button', { name: 'Take the tour' })).toBeInTheDocument();
    expect(within(panel()).getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/docs');
  });

  it('opens and closes through the toggle, which owns the open state', () => {
    renderAt('/dashboard');
    expect(panel()).toHaveAttribute('data-state', 'closed');

    fireEvent.click(toggle());
    expect(panel()).toHaveAttribute('data-state', 'open');
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle());
    expect(panel()).toHaveAttribute('data-state', 'closed');
  });

  it('keeps the search pill in the bar, outside the drawer', () => {
    renderAt('/dashboard');
    const pill = screen.getByRole('button', { name: 'Search genes, projects, comparisons' });
    expect(panel().contains(pill)).toBe(false);
  });

  it('says what the search pill searches, in its visible text as in its accessible name', () => {
    renderAt('/dashboard');
    const pill = screen.getByRole('button', { name: 'Search genes, projects, comparisons' });
    // Le libelle visible est le nom accessible (etiquette dans le nom, WCAG 2.5.3) :
    // un utilisateur de commande vocale dit ce qu'il lit.
    expect(pill).toHaveTextContent('Search genes, projects, comparisons');
    expect(pill).toHaveTextContent('⌘K');
    expect(pill).toHaveAttribute('aria-keyshortcuts', 'Meta+K Control+K');
  });
});
