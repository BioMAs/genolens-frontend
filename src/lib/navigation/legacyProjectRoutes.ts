/**
 * Les anciennes routes d'un projet, et la page qui les remplace.
 *
 * La lecture d'une etude a deux pages : l'etude (`/projects/{id}`) et la
 * comparaison (`/projects/{id}/compare`). Les cinq autres routes d'un projet
 * (analyses, une analyse, multi-comparaison, nuage de contrastes) n'ont plus
 * d'ecran : elles renvoient ici. `/setup` et `/analyses/new` renvoient vers la
 * creation d'etude (`/new?project=<id>`).
 *
 * Cette table est la SEULE source de la correspondance : les pages qui
 * redirigent appellent `legacyProjectRedirect` au lieu de recopier la cible.
 * Trois copies de `/projects/${id}/compare` se desynchronisent le jour ou la
 * route change.
 *
 * Le chemin est lu SEGMENT PAR SEGMENT, en entier. Un prefixe ne suffit pas :
 * `/projects/p1/analyses/a1/comparisons/KO_vs_WT` commence comme une analyse
 * mais est une autre page, qui garde son ecran. Un seul « / » final est
 * tolere (`/analyses/` est `/analyses`) ; deux ne le sont pas.
 *
 * L'identifiant est repris TEL QUE RECU : un chemin porte deja ses octets
 * encodes, et le decoder ou le reencoder changerait la cible.
 */

/** La cible de l'ancienne route, ou `null` quand le chemin n'en est pas une. */
export function legacyProjectRedirect(pathname: string): string | null {
  // Un seul « / » final : `/projects/p1/analyses/` est la meme page.
  const path = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const [leading, root, id, section, leaf, ...deeper] = path.split('/');

  // `leading` est le vide avant le premier « / » : un chemin relatif n'en a pas.
  if (leading !== '' || root !== 'projects' || !id) return null;
  if (deeper.length > 0) return null;

  const study = `/projects/${id}`;
  switch (section) {
    case 'analyses':
      // `/analyses/new` creait une analyse : c'est la creation d'etude, pas une
      // analyse nommee « new ». Un segment vide (`/analyses//`) n'est rien.
      if (leaf === undefined) return study;
      if (leaf === 'new') return `/new?project=${id}`;
      return leaf === '' ? null : study;
    case 'multi-comparison':
    case 'contrast-scatter':
      return leaf === undefined ? `${study}/compare` : null;
    case 'setup':
      return leaf === undefined ? `/new?project=${id}` : null;
    default:
      return null;
  }
}
