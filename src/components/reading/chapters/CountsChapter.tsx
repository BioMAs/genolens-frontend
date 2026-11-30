'use client';

import { Button } from '@/components/ui/button';
import VolcanoPanel from '@/components/comparison/explorer/VolcanoPanel';
import type { Dataset } from '@/types';
import ChapterTools, { type ChapterTool } from '../ChapterTools';
import ReadingChapter from '../ReadingChapter';
import type { FocusKind } from '../readingRoutes';

interface CountsChapterProps {
  degDataset: Dataset;
  comparisonName: string;
  onOpenFocus: (kind: FocusKind) => void;
  /** La largeur que la grille du tableau de bord donne à la carte. */
  className?: string;
}

/** Les autres vues des comptes, sous le volcano : chacune monte un outil de l'ancienne page. */
const TOOLS: ReadonlyArray<ChapterTool> = [
  { label: 'Heatmap', focus: 'heatmap' },
  { label: 'Method statistics', focus: 'methods' },
  { label: 'Custom charts', focus: 'charts' },
  { label: 'Database lookup', focus: 'lookup' },
];

/**
 * Chapitre 1, « How many genes change? » : le volcano existant, inchangé, et sous lui la rangée
 * discrète des autres vues (heatmap, statistiques des méthodes, graphiques libres, recherche en
 * base).
 *
 * Les trois chiffres (up, down, testés) ne sont plus ici mais en tête de page, dans la carte du
 * coup d'œil (`GlanceCounts`), à côté de la lecture IA : ce chapitre en est la preuve.
 */
export default function CountsChapter({
  degDataset,
  comparisonName,
  onOpenFocus,
  className,
}: CountsChapterProps) {
  return (
    <ReadingChapter
      part="counts"
      number={1}
      title="How many genes change?"
      className={className}
      action={
        <Button variant="outline" size="sm" onClick={() => onOpenFocus('volcano')}>
          Open the volcano
        </Button>
      }
    >
      <VolcanoPanel dataset={degDataset} comparisonName={comparisonName} />
      <ChapterTools label="More views of the counts" tools={TOOLS} onOpenFocus={onOpenFocus} />
    </ReadingChapter>
  );
}
