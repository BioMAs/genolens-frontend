/**
 * Les cinq chiffres de Comparer, comptés dans la réponse du nuage de contrastes : le signe sépare
 * le même sens en haut et en bas, les trois autres sont les comptes du serveur.
 */
import { compareFigures } from '@/components/study/compareFigures';
import type { ContrastScatterResult } from '@/hooks/useContrastScatter';
import scatterJson from '../../fixtures/contrastScatter.json';

const result = () => JSON.parse(JSON.stringify(scatterJson)) as ContrastScatterResult;

describe('compareFigures', () => {
  it('splits the genes that move the same way by their sign, and takes the rest from the counts', () => {
    expect(compareFigures(result())).toEqual({
      upInBoth: 2,
      downInBoth: 1,
      onlyFirst: 2,
      onlySecond: 1,
      opposite: 1,
    });
  });

  it('counts up and down in both so that together they are the genes that agree', () => {
    const figures = compareFigures(result());
    expect(figures.upInBoth + figures.downInBoth).toBe(result().counts.concordant);
  });

  it('counts nothing for an empty response', () => {
    const empty = result();
    empty.points = [];
    empty.counts = { ...empty.counts, concordant: 0, discordant: 0, specific_a: 0, specific_b: 0 };
    expect(compareFigures(empty)).toEqual({
      upInBoth: 0,
      downInBoth: 0,
      onlyFirst: 0,
      onlySecond: 0,
      opposite: 0,
    });
  });
});
