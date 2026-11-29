import { resolveBreadcrumb } from '@/lib/navigation/breadcrumbs';

/**
 * La TopBar dérivait son titre de 19 `if` successifs pour produire UN mot.
 * Sur sept routes ce mot était la même chaîne que le `<h1>` de la page ;
 * sur les autres, un nom générique qui n'apprenait rien.
 *
 * Ce module est le repli : il doit produire une piste correcte à partir de
 * l'URL SEULE, pour qu'une page pas encore migrée reste correctement située.
 */
describe('resolveBreadcrumb', () => {
  const labels = (p: string) => resolveBreadcrumb(p).map((c) => c.label);

  it('situe une route simple', () => {
    // L'accueil s'appelle « Home » partout : la racine des autres pistes y mene, et la piste de la
    // page elle-meme ne doit pas la contredire par un autre mot.
    expect(labels('/dashboard')).toEqual(['Home']);
    expect(labels('/')).toEqual(['Home']);
  });

  it('construit le chemin complet d’un outil imbriqué', () => {
    expect(labels('/tools/power-analysis')).toEqual(['Tools', 'Power Analysis']);
    expect(resolveBreadcrumb('/tools/power-analysis')[0].href).toBe('/tools');
  });

  it('ne lie jamais la dernière miette', () => {
    const crumbs = resolveBreadcrumb('/tools/power-analysis');
    expect(crumbs[crumbs.length - 1].href).toBeUndefined();
  });

  it('ramène une comparaison lue dans une analyse à l’étude, la page d’analyse n’existant plus', () => {
    // La page d'analyse redirige vers l'étude : une miette « Analysis » y renverrait par détour.
    expect(labels('/projects/p1/analyses/a1/comparisons/KO_vs_WT')).toEqual([
      'Home',
      'Project',
      'KO vs WT',
    ]);
    expect(resolveBreadcrumb('/projects/p1/analyses/a1/comparisons/KO_vs_WT')[1].href).toBe(
      '/projects/p1'
    );
  });

  it('situe la page Comparer sous l’étude', () => {
    expect(labels('/projects/p1/compare')).toEqual(['Home', 'Project', 'Compare']);
    expect(resolveBreadcrumb('/projects/p1/compare')[1].href).toBe('/projects/p1');
  });

  it.each([
    '/projects/p1/analyses/a1/comparisons/KO_vs_WT',
    '/projects/p1/comparisons/KO_vs_WT',
    '/projects/p1/compare',
    '/projects/p1/datasets/d1/clustering',
    '/projects/p1/setup',
    '/projects/p1',
  ])('ne lie aucune miette de %s vers une route redirigée', (path) => {
    const hrefs = resolveBreadcrumb(path).map((c) => c.href ?? '');
    expect(hrefs.filter((h) => /\/(analyses|multi-comparison|contrast-scatter)(\/|$)/.test(h))).toEqual([]);
  });

  // `/projects` redirige vers l'accueil (lot 5) : une racine « Projects → /projects » ferait passer
  // chaque clic de retour par une redirection, et nommerait une page qui n'existe plus.
  it.each([
    '/projects/p1',
    '/projects/p1/compare',
    '/projects/p1/setup',
    '/projects/p1/comparisons/KO_vs_WT',
    '/projects/p1/analyses/a1/comparisons/KO_vs_WT',
    '/projects/p1/datasets/d1',
    '/projects/p1/datasets/d1/clustering',
  ])('part de l’accueil pour %s : « Home », vers /dashboard', (path) => {
    expect(resolveBreadcrumb(path)[0]).toEqual({ label: 'Home', href: '/dashboard' });
  });

  it.each([
    '/dashboard',
    '/projects/p1',
    '/projects/p1/compare',
    '/projects/p1/comparisons/KO_vs_WT',
    '/projects/p1/datasets/d1/clustering',
    '/tools/power-analysis',
    '/new',
  ])('ne lie aucune miette de %s vers /projects ni /comparisons, qui redirigent', (path) => {
    const hrefs = resolveBreadcrumb(path).map((c) => c.href ?? '');
    expect(hrefs.filter((h) => h === '/projects' || h === '/comparisons')).toEqual([]);
  });

  it('nomme la page de nouvelle analyse', () => {
    expect(resolveBreadcrumb('/new')).toEqual([{ label: 'New analysis', href: undefined }]);
  });

  it('rend lisible un nom de comparaison', () => {
    expect(labels('/projects/p1/comparisons/Treated_vs_Control')).toContain('Treated vs Control');
  });

  it('décode les segments échappés', () => {
    expect(labels('/projects/p1/comparisons/KO%20D14_vs_WT')).toContain('KO D14 vs WT');
  });

  it('reconstruit les href avec les identifiants BRUTS, pas embellis', () => {
    // Un href embelli pointerait vers une route inexistante.
    const crumbs = resolveBreadcrumb('/projects/abc-123/datasets/d-1');
    expect(crumbs.find((c) => c.label === 'Project')?.href).toBe('/projects/abc-123');
  });

  it('retombe sur la forme du chemin pour une route inconnue', () => {
    expect(labels('/quelque/chose/inconnu')).toEqual(['Quelque', 'Chose', 'Inconnu']);
  });

  it('renvoie toujours au moins une miette', () => {
    expect(resolveBreadcrumb('/').length).toBeGreaterThan(0);
    expect(resolveBreadcrumb('').length).toBeGreaterThan(0);
  });
});
