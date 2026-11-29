/**
 * L'adresse de la nouvelle analyse : `/new`, pré-réglée sur une étude (`?project=`) et, pour une
 * relance, sur l'analyse d'origine (`?rerun=`).
 *
 * Les valeurs reçues sont les identifiants eux-mêmes (décodés) ; chacune est encodée par
 * `encodeURIComponent` comme une valeur de requête : un `&`, un `=`, un `+` (lu comme une espace)
 * ou un `#` dans un identifiant ne coupe pas l'adresse. Une valeur vide est omise.
 *
 * `/new` ne lit pas encore `rerun` (l'assistant ne le lisait pas non plus) : l'adresse le garde
 * pour qu'une relance pré-remplie puisse s'y brancher sans changer les liens.
 */
export function newAnalysisHref(projectId?: string, rerun?: string): string {
  const query: string[] = [];
  if (projectId) query.push(`project=${encodeURIComponent(projectId)}`);
  if (rerun) query.push(`rerun=${encodeURIComponent(rerun)}`);
  return query.length > 0 ? `/new?${query.join('&')}` : '/new';
}
