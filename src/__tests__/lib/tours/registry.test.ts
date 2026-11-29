import { TOURS, getTour, tourIdForPathname } from '@/lib/tours/registry';

describe('tour registry', () => {
  it('every tour has a positive version and at least one step', () => {
    for (const tour of Object.values(TOURS)) {
      expect(tour.version).toBeGreaterThan(0);
      expect(tour.steps.length).toBeGreaterThan(0);
    }
  });

  it('element-anchored steps use a data-tour selector', () => {
    for (const tour of Object.values(TOURS)) {
      for (const step of tour.steps) {
        if (typeof step.element === 'string') {
          expect(step.element).toMatch(/^\[data-tour="[a-z-]+"\]$/);
        }
      }
    }
  });

  it('ne cite plus les destinations de la barre du haut : « nav-workspace » a disparu avec elles', () => {
    const elements = TOURS.dashboard.steps.map((s) => s.element);
    expect(elements).not.toContain('[data-tour="nav-workspace"]');
    expect(elements).not.toContain('[data-tour="sidebar-workspace"]');
  });

  it('dit ou sont passes les outils : l’etape de navigation est devenue celle de la recherche ⌘K', () => {
    const search = TOURS.dashboard.steps.find((s) => s.element === '[data-tour="search"]');
    expect(search).toBeDefined();
    expect(search?.popover?.title).toBe('Search and tools');
    // Les outils n'ont plus d'autre entree que la palette : la visite doit le dire.
    expect(search?.popover?.description).toMatch(/⌘K/);
    expect(search?.popover?.description).toMatch(/power analysis/i);
    expect(search?.popover?.description).toMatch(/ontology/i);
    expect(search?.popover?.description).toMatch(/drug discovery/i);
    // La barre est en haut : une bulle a droite serait hors de l'ecran. Et elle ne parle plus de menu lateral.
    expect(search?.popover?.side).toBe('bottom');
    expect(search?.popover?.description).not.toMatch(/side ?menu|sidebar|home page|destination/i);
  });

  it('place l’etape de recherche avant celle de l’activite, et laisse « Help » en dernier', () => {
    const elements = TOURS.dashboard.steps.map((s) => s.element);
    expect(elements.indexOf('[data-tour="search"]')).toBe(1);
    expect(elements.at(-1)).toBe('[data-tour="help-button"]');
  });

  it('ne cite plus les onglets du projet, remplaces par la page d’etude', () => {
    const elements = TOURS['project-overview'].steps.map((s) => s.element);
    expect(elements).not.toContain('[data-tour="nav-project"]');
    expect(elements).toContain('[data-tour="project-overview"]');
  });

  it('n’a plus la visite des analyses : sa page redirige vers l’etude, et ses deux ancres n’existent plus', () => {
    expect(Object.keys(TOURS).sort()).toEqual(['dashboard', 'project-overview']);
  });

  it('describes the help step as the Help menu, not as a replay button', () => {
    const help = TOURS.dashboard.steps.find((s) => s.element === '[data-tour="help-button"]');
    expect(help).toBeDefined();
    expect(help?.popover?.title).toBe('Help');
    expect(help?.popover?.description).toMatch(/menu/i);
    expect(help?.popover?.description).toMatch(/guide/i);
    expect(help?.popover?.description).toMatch(/documentation/i);
    expect(help?.popover?.description).not.toMatch(/this button/i);
  });

  it('getTour returns the matching definition', () => {
    expect(getTour('dashboard').id).toBe('dashboard');
  });

  it('maps pathnames to tour ids', () => {
    expect(tourIdForPathname('/dashboard')).toBe('dashboard');
    expect(tourIdForPathname('/projects/abc')).toBe('project-overview');
    // La liste des analyses redirige vers l'etude : elle n'a plus de visite propre.
    expect(tourIdForPathname('/projects/abc/analyses')).toBeNull();
    expect(tourIdForPathname('/projects/abc/setup')).toBeNull();
    expect(tourIdForPathname('/login')).toBeNull();
  });
});
