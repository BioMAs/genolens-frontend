/**
 * Les cinq chiffres de Comparer, lus dans la réponse du nuage de contrastes.
 *
 * Aucun second calcul : ce sont les groupes que le serveur a donnés à chaque gène, ceux que le
 * nuage dessine et que sa légende compte. Sans React, pour que ce qu'on compte se teste seul.
 *
 * - `Up in both` / `Down in both` : les gènes significatifs dans les deux comparaisons et dans le
 *   même sens (le groupe `concordant`), séparés par le signe de leur log2FC ;
 * - `Opposite directions` : significatifs dans les deux, en sens inverse (`discordant`) ;
 * - `Only in the first` / `Only in the second` : significatifs dans l'une et pas dans l'autre
 *   (`specific_a`, `specific_b`), parmi les gènes testés dans les deux.
 */

import type { ContrastScatterResult } from '@/hooks/useContrastScatter';

export interface CompareFigures {
  upInBoth: number;
  downInBoth: number;
  onlyFirst: number;
  onlySecond: number;
  opposite: number;
}

export function compareFigures(result: ContrastScatterResult): CompareFigures {
  let upInBoth = 0;
  let downInBoth = 0;
  for (const point of result.points) {
    if (point.quadrant !== 'concordant') continue;
    // Les deux log2FC ont le même signe : celui du premier suffit.
    if (point.logfc_a > 0) upInBoth += 1;
    else if (point.logfc_a < 0) downInBoth += 1;
  }
  return {
    upInBoth,
    downInBoth,
    onlyFirst: result.counts.specific_a,
    onlySecond: result.counts.specific_b,
    opposite: result.counts.discordant,
  };
}
