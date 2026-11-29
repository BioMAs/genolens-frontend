/**
 * Les anciennes routes d'un projet, et la page qui les remplace.
 *
 * La lecture d'une etude a deux pages : l'etude (`/projects/{id}`) et la
 * comparaison (`/projects/{id}/compare`). Les cinq autres routes d'un projet
 * (analyses, une analyse, multi-comparaison, nuage de contrastes) n'ont plus
 * d'ecran : elles renvoient ici. `/setup` et `/analyses/new` renvoient vers la
 * nouvelle analyse (`/new?project=<id>`), avec le `?rerun=` recu.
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
 * Dans un CHEMIN cible, l'identifiant est repris TEL QUE RECU : un chemin porte
 * deja ses octets encodes, et le decoder ou le reencoder changerait la cible.
 * Dans la REQUETE de `/new`, il devient une valeur de requete : le segment est
 * decode puis encode par `encodeURIComponent` (`newAnalysisHref`). Un segment
 * deja encode (`a%26b`, ce que Next remet) ressort identique ; un `&`, un `=`
 * ou un `+` reste legal en clair dans un chemin, mais couperait la requete
 * (`project=a&b`) ou s'y lirait comme une espace : il est encode.
 */
import { newAnalysisHref } from './newAnalysisRoute';

/** Les parametres d'une page, tels que Next les donne : decodes, une cle repetee en tableau. */
export type LegacyQuery = Record<string, string | string[] | undefined>;

const firstOf = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Le segment decode, ou tel quel s'il est mal encode (`%zz`). */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * La cible de l'ancienne route, ou `null` quand le chemin n'en est pas une.
 * `query` ne sert qu'aux cibles `/new`, qui reprennent son `rerun`.
 */
export function legacyProjectRedirect(pathname: string, query: LegacyQuery = {}): string | null {
  // Un seul « / » final : `/projects/p1/analyses/` est la meme page.
  const path = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const [leading, root, id, section, leaf, ...deeper] = path.split('/');

  // `leading` est le vide avant le premier « / » : un chemin relatif n'en a pas.
  if (leading !== '' || root !== 'projects' || !id) return null;
  if (deeper.length > 0) return null;

  const study = `/projects/${id}`;
  const newAnalysis = () => newAnalysisHref(decodeSegment(id), firstOf(query.rerun));
  switch (section) {
    case 'analyses':
      // `/analyses/new` creait une analyse : c'est la nouvelle analyse, pas une
      // analyse nommee « new ». Un segment vide (`/analyses//`) n'est rien.
      if (leaf === undefined) return study;
      if (leaf === 'new') return newAnalysis();
      return leaf === '' ? null : study;
    case 'multi-comparison':
    case 'contrast-scatter':
      return leaf === undefined ? `${study}/compare` : null;
    case 'setup':
      return leaf === undefined ? newAnalysis() : null;
    default:
      return null;
  }
}
