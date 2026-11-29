import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';

/**
 * L'adresse de la nouvelle analyse : `/new`, pré-réglée sur une étude (`?project=`) et, pour une
 * relance, sur l'analyse d'origine (`?rerun=`). Chaque valeur est encodée comme une valeur de
 * requête : un `&`, un `=`, un `+` ou un `#` dans un identifiant ne coupe pas l'adresse.
 */
describe('newAnalysisHref', () => {
  it('ouvre /new seule, sans étude', () => {
    expect(newAnalysisHref()).toBe('/new');
    expect(newAnalysisHref('')).toBe('/new');
  });

  it('nomme l’étude dans ?project=, encodée comme une valeur de requête', () => {
    expect(newAnalysisHref('p1')).toBe('/new?project=p1');
    expect(newAnalysisHref('a&b=c d+e#f')).toBe('/new?project=a%26b%3Dc%20d%2Be%23f');
  });

  it('porte l’analyse à relancer dans ?rerun=', () => {
    expect(newAnalysisHref('p1', 'a1')).toBe('/new?project=p1&rerun=a1');
    expect(newAnalysisHref('p1', 'x&y')).toBe('/new?project=p1&rerun=x%26y');
    expect(newAnalysisHref('p1', '')).toBe('/new?project=p1');
  });
});
