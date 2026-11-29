'use client';

/**
 * « Reprocess DEG » pour un jeu DEG de l'étude.
 *
 * Le geste que l'en-tête de l'ancienne comparaison (`ComparisonHeader`, dans son menu) puis la vue
 * « Methods » de la lecture offraient : un recalcul rare et long, qui a sa place avec la méthode
 * de l'étude et non à côté de la lecture. Même hook (`useReprocessDeg`), donc même requête
 * (`POST /datasets/{id}/reprocess`), même sondage, mêmes messages, et pas de confirmation :
 * aucun des deux n'en demandait. Le bouton dit quand il tourne et n'en lance pas un second.
 *
 * Un bouton par jeu : son nom accessible porte celui du jeu, pour qu'on sache lequel on relance
 * quand l'étude en a plusieurs.
 */

import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useReprocessDeg } from '@/hooks/useReprocessDeg';
import type { Dataset } from '@/types';

export default function ReprocessDegAction({
  dataset,
  projectId,
}: {
  dataset: Dataset;
  projectId: string;
}) {
  const reprocess = useReprocessDeg(dataset.id, projectId);
  const label = reprocess.reprocessing ? 'Reprocessing…' : 'Reprocess DEG';
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <span className="min-w-0 truncate text-body-sm text-secondary" title={dataset.name}>
        {dataset.name}
      </span>
      <span className="flex flex-wrap items-center gap-3">
        {reprocess.error && <span className="text-body-sm text-danger">{reprocess.error}</span>}
        <Button
          variant="ghost"
          size="sm"
          disabled={reprocess.reprocessing}
          onClick={reprocess.start}
          // Le nom visible d'abord, puis le jeu : on entend lequel on relance.
          aria-label={`${label}, ${dataset.name}`}
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', reprocess.reprocessing && 'animate-spin motion-reduce:animate-none')}
            aria-hidden
          />
          {label}
        </Button>
      </span>
    </li>
  );
}
