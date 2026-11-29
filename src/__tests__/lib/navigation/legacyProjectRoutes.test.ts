import { legacyProjectRedirect } from '@/lib/navigation/legacyProjectRoutes';

/**
 * Les anciennes routes d'un projet renvoient vers les deux pages qui les
 * remplacent : l'etude (`/projects/{id}`) et la comparaison (`/compare`).
 *
 * Le helper ne reconnait que les chemins ENTIERS de la table : une route plus
 * profonde (la comparaison d'une analyse, par exemple) garde son propre ecran
 * et doit rendre `null`, pas etre avalee par un prefixe.
 */
describe('legacyProjectRedirect', () => {
  it.each([
    ['/projects/p1/analyses', '/projects/p1'],
    ['/projects/p1/analyses/a1', '/projects/p1'],
    ['/projects/p1/multi-comparison', '/projects/p1/compare'],
    ['/projects/p1/contrast-scatter', '/projects/p1/compare'],
    ['/projects/p1/setup', '/new?project=p1'],
    ['/projects/p1/analyses/new', '/new?project=p1'],
  ])('%s -> %s', (pathname, target) => {
    expect(legacyProjectRedirect(pathname)).toBe(target);
  });

  it('tolere un seul « / » final, avec le meme resultat', () => {
    expect(legacyProjectRedirect('/projects/p1/analyses/')).toBe('/projects/p1');
    expect(legacyProjectRedirect('/projects/p1/analyses/a1/')).toBe('/projects/p1');
    expect(legacyProjectRedirect('/projects/p1/multi-comparison/')).toBe('/projects/p1/compare');
    expect(legacyProjectRedirect('/projects/p1/contrast-scatter/')).toBe('/projects/p1/compare');
    expect(legacyProjectRedirect('/projects/p1/setup/')).toBe('/new?project=p1');
    expect(legacyProjectRedirect('/projects/p1/analyses/new/')).toBe('/new?project=p1');
  });

  it('ne tolere pas deux « / » finals', () => {
    expect(legacyProjectRedirect('/projects/p1/analyses//')).toBeNull();
    expect(legacyProjectRedirect('/projects/p1/setup//')).toBeNull();
  });

  it.each([
    // L'etude elle-meme et ce qui n'est pas une ancienne route.
    '/projects/p1',
    '/projects/p1/',
    '/projects/p1/compare',
    '/projects/p1/comparisons/KO_vs_WT',
    '/projects/p1/datasets/d1',
    '/projects',
    '/dashboard',
    '/',
    '',
    // La comparaison atteinte via une analyse garde son ecran : elle n'est pas
    // l'analyse, et le prefixe `/analyses/{aid}` ne doit pas l'avaler.
    '/projects/p1/analyses/a1/comparisons/KO_vs_WT',
    '/projects/p1/analyses/a1/comparisons',
    // Plus profond que les formes de la table.
    '/projects/p1/analyses/a1/extra',
    '/projects/p1/analyses/new/extra',
    '/projects/p1/multi-comparison/extra',
    '/projects/p1/contrast-scatter/extra',
    '/projects/p1/setup/extra',
    // Voisines d'une route de la table : meme debut, autre route.
    '/projects/p1/multi-comparisons',
    '/projects/p1/analysesx',
    '/projects/p1/setups',
    // Segments vides : pas d'identifiant, pas de redirection.
    '/projects//analyses',
    '/projects//setup',
    // Autre racine, ou casse differente : les routes sont sensibles a la casse.
    '/project/p1/analyses',
    '/Projects/p1/analyses',
    '/admin/projects/p1/analyses',
  ])('%j -> null', (pathname) => {
    expect(legacyProjectRedirect(pathname)).toBeNull();
  });

  it('laisse l’identifiant tel que recu, sans le decoder ni le reencoder', () => {
    // Un chemin recu porte deja ses octets encodes : `a%20b` doit ressortir
    // `a%20b` (et non `a b`, ni `a%2520b`), y compris dans la requete de `/new`.
    expect(legacyProjectRedirect('/projects/a%20b%2Fc/analyses/x%23y')).toBe('/projects/a%20b%2Fc');
    expect(legacyProjectRedirect('/projects/a%20b%2Fc/multi-comparison')).toBe(
      '/projects/a%20b%2Fc/compare',
    );
    expect(legacyProjectRedirect('/projects/a%26b%3Dc/setup')).toBe('/new?project=a%26b%3Dc');
    expect(legacyProjectRedirect('/projects/a%20b/analyses/new')).toBe('/new?project=a%20b');
  });

  it('encode l’identifiant comme une valeur de requete dans /new, meme recu avec ses delimiteurs bruts', () => {
    // Un segment de chemin peut porter `&`, `=` ou `+` en clair ; dans la requete de `/new`, ils
    // couperaient la valeur (`project=a&b=c`) ou deviendraient une espace (`+`).
    expect(legacyProjectRedirect('/projects/a&b=c/setup')).toBe('/new?project=a%26b%3Dc');
    expect(legacyProjectRedirect('/projects/a+b/analyses/new')).toBe('/new?project=a%2Bb');
    // Un segment mal encode est repris tel quel, puis encode.
    expect(legacyProjectRedirect('/projects/a%zz/setup')).toBe('/new?project=a%25zz');
  });

  it('transmet ?rerun= a /new, et seulement a /new', () => {
    expect(legacyProjectRedirect('/projects/p1/setup', { rerun: 'a1' })).toBe(
      '/new?project=p1&rerun=a1',
    );
    expect(legacyProjectRedirect('/projects/p1/analyses/new', { rerun: 'a&1' })).toBe(
      '/new?project=p1&rerun=a%261',
    );
    // Repete : le premier ; vide : rien.
    expect(legacyProjectRedirect('/projects/p1/setup', { rerun: ['a1', 'a2'] })).toBe(
      '/new?project=p1&rerun=a1',
    );
    expect(legacyProjectRedirect('/projects/p1/setup', { rerun: '' })).toBe('/new?project=p1');
    // Les autres cibles n'en font rien.
    expect(legacyProjectRedirect('/projects/p1/analyses', { rerun: 'a1' })).toBe('/projects/p1');
    expect(legacyProjectRedirect('/projects/p1/multi-comparison', { rerun: 'a1' })).toBe(
      '/projects/p1/compare',
    );
  });
});
