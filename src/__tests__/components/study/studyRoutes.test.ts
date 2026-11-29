/**
 * Les adresses de Comparer : ce que la table écrit (`c=<nom>` et `ds=<jeu>` côte à côte, dans le
 * même ordre) et ce que la page relit. Sans React : le contrat d'URL se teste seul.
 */
import { compareHref, readCompareQuery } from '@/components/study/studyRoutes';

const SPACED = 'UVB 24 h + active';

/** Ce que Next donne à une page : les valeurs décodées, les clés répétées en tableau. */
function nextSearchParams(search: string) {
  const parsed = new URLSearchParams(search);
  const record: Record<string, string | string[]> = {};
  for (const key of new Set(parsed.keys())) record[key] = parsed.getAll(key);
  return record;
}

describe('compareHref', () => {
  it('writes a dataset id beside each name, in the same order', () => {
    expect(
      compareHref('p1', [
        { name: 'KO_vs_WT', datasetId: 'deg-1' },
        { name: 'HET_vs_WT', datasetId: 'deg-2' },
      ])
    ).toBe('/projects/p1/compare?c=KO_vs_WT&ds=deg-1&c=HET_vs_WT&ds=deg-2');
  });

  it('encodes a name with spaces and a plus sign, never writing a bare + ', () => {
    const href = compareHref('p1', [
      { name: SPACED, datasetId: 'deg-1' },
      { name: 'KO_vs_WT', datasetId: 'deg-2' },
    ]);
    expect(href).toContain('c=UVB%2024%20h%20%2B%20active&ds=deg-1');
    expect(href).not.toMatch(/c=[^&]*\+/);
  });

  it('writes no query for nothing to compare', () => {
    expect(compareHref('p1', [])).toBe('/projects/p1/compare');
  });
});

describe('readCompareQuery', () => {
  it('reads ?c=UVB%2024%20h%20%2B%20active back as the name it was written from', () => {
    const { names } = readCompareQuery(nextSearchParams('c=UVB%2024%20h%20%2B%20active'));
    expect(names).toEqual([SPACED]);
  });

  it('round-trips what compareHref writes', () => {
    const picks = [
      { name: SPACED, datasetId: 'deg-1' },
      { name: 'a&b=c', datasetId: 'deg-2' },
    ];
    const href = compareHref('p1', picks);
    const { names, datasetIds } = readCompareQuery(nextSearchParams(href.split('?')[1]));
    expect(names).toEqual(['UVB 24 h + active', 'a&b=c']);
    expect(datasetIds).toEqual(['deg-1', 'deg-2']);
  });

  it('reads a single c as one name, and nothing as none', () => {
    expect(readCompareQuery({ c: 'KO_vs_WT' })).toEqual({ names: ['KO_vs_WT'], datasetIds: [] });
    expect(readCompareQuery({})).toEqual({ names: [], datasetIds: [] });
  });

  it('keeps an old ?c=-only link working: names, no dataset ids', () => {
    expect(readCompareQuery({ c: ['KO_vs_WT', 'HET_vs_WT'] })).toEqual({
      names: ['KO_vs_WT', 'HET_vs_WT'],
      datasetIds: [],
    });
  });

  it('ignores ds when it does not pair with every c, rather than shifting it onto the wrong name', () => {
    expect(readCompareQuery({ c: ['A', 'B'], ds: ['deg-1'] })).toEqual({
      names: ['A', 'B'],
      datasetIds: [],
    });
  });

  it('drops an empty name together with its dataset id', () => {
    expect(readCompareQuery({ c: ['', 'B'], ds: ['deg-1', 'deg-2'] })).toEqual({
      names: ['B'],
      datasetIds: ['deg-2'],
    });
  });
});
