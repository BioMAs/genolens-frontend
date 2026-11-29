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

  it('place la recherche juste apres l’accueil, et laisse « Help » en dernier', () => {
    const elements = TOURS.dashboard.steps.map((s) => s.element);
    expect(elements.indexOf('[data-tour="search"]')).toBe(1);
    expect(elements.at(-1)).toBe('[data-tour="help-button"]');
  });

  it('est refaite pour le nouvel accueil : sa version a change, pour que chacun la revoie', () => {
    // La version 1 etait celle du tableau de bord (chiffres, forfait, « New Project »).
    expect(TOURS.dashboard.version).toBeGreaterThan(1);
  });

  it('ne cite plus un seul bloc de l’ancien tableau de bord', () => {
    const elements = TOURS.dashboard.steps.map((s) => s.element);
    for (const gone of ['dashboard-welcome', 'dashboard-kpis', 'dashboard-plan', 'dashboard-new-project']) {
      expect(elements).not.toContain(`[data-tour="${gone}"]`);
    }
  });

  it('montre l’accueil tel qu’il est : « New analysis » dans la barre, puis les etudes', () => {
    const steps = TOURS.dashboard.steps;
    const create = steps.find((s) => s.element === '[data-tour="new-analysis"]');
    expect(create?.popover?.title).toBe('New analysis');
    expect(create?.popover?.description).toMatch(/count table/i);
    // La barre est en haut : une bulle a droite ou a gauche sortirait de l'ecran.
    expect(create?.popover?.side).toBe('bottom');

    const studies = steps.find((s) => s.element === '[data-tour="home-studies"]');
    expect(studies?.popover?.title).toBe('Your studies');
    expect(studies?.popover?.description).toMatch(/computing/i);
    expect(studies?.popover?.description).toMatch(/last reading|read/i);

    // Rien ne parle plus de projets, de forfait ni de chiffres cles : l'accueil n'a plus ces blocs.
    const text = steps.map((s) => `${s.popover?.title} ${s.popover?.description}`).join(' ');
    expect(text).not.toMatch(/key metrics|your plan|create a project|recent projects/i);
  });

  it('ancre la visite sur ce qui est toujours la : les etudes, meme sans etude et meme en chargement', () => {
    // L'etape des etudes suit la seule ancre posee par chaque etat de la page (voir HomePage.test).
    const anchored = TOURS.dashboard.steps.filter((s) => typeof s.element === 'string');
    expect(anchored.map((s) => s.element)).toContain('[data-tour="home-studies"]');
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
