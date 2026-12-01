'use client';

/**
 * « DEG patterns » d'une analyse prête : les DEG de toutes ses comparaisons, classés par la forme
 * de leur profil sur toutes ses conditions.
 *
 * Le module que la page d'analyse montait (`DEGPatternsView`), ouvert ici dans une boîte, avec les
 * mêmes entrées : la matrice de l'analyse, ses sources DEG (une par comparaison), la carte
 * échantillon → condition de sa feuille d'échantillons (lue par la colonne de condition de
 * l'analyse ; dans un plan à plusieurs facteurs, la cellule de chaque échantillon, telle que le
 * serveur l'a notée, sans lire la feuille), et son nom. L'appelant ne propose l'action qu'aux
 * mêmes conditions : une matrice et au moins une source.
 *
 * **Le verrou** est celui de la lecture (`useModuleAccess().science`, `LockedPart`) : sans le
 * module scientifique, le bouton porte le cadenas et `, not in your plan` en texte masqué, et la
 * boîte dit ce qui manque — `DEGPatternsView` n'est pas monté, la feuille d'échantillons n'est pas
 * lue. Tant que le profil n'est pas arrivé, ni cadenas ni module : la boîte attend.
 */

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import DEGPatternsView from '@/components/DEGPatternsView';
import LockedPart from '@/components/reading/LockedPart';
import { useModuleAccess } from '@/hooks/useModuleAccess';
import { useSampleConditionMap } from '@/hooks/useSampleConditionMap';
import type { DegSource } from '@/hooks/useDegPatterns';
import type { Dataset, SelfServiceAnalysis } from '@/types';

/** Le texte masqué d'un outil que le plan n'inclut pas, celui de la lecture. */
const NOT_IN_PLAN = 'not in your plan';

const LOCKED = {
  title: 'DEG patterns need the scientific module',
  body: 'Groups the genes that change across every condition of an analysis by the shape of their profile. Your plan does not include it.',
};

interface DegPatternsActionProps {
  analysis: SelfServiceAnalysis;
  matrixDatasetId: string;
  degSources: DegSource[];
  /** La feuille d'échantillons de l'analyse ; ses conditions forment l'axe des profils. */
  samplesDataset: Dataset | undefined;
  /** Dans un plan à plusieurs facteurs, la cellule de chaque échantillon : elle fait l'axe des profils. */
  sampleCells?: Record<string, string> | null;
}

export default function DegPatternsAction({
  analysis,
  matrixDatasetId,
  degSources,
  samplesDataset,
  sampleCells,
}: DegPatternsActionProps) {
  const access = useModuleAccess();
  const [open, setOpen] = useState(false);
  // Pas de cadenas tant que le profil n'est pas arrivé : tous les drapeaux sont faux d'ici là.
  const locked = access.loaded && !access.science;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        aria-label={locked ? `DEG patterns, ${NOT_IN_PLAN}` : undefined}
        onClick={() => setOpen(true)}
      >
        {locked && <Lock className="h-3.5 w-3.5" aria-hidden />}
        <span>
          DEG patterns
          {locked && <span className="sr-only">{`, ${NOT_IN_PLAN}`}</span>}
        </span>
      </Button>
      {open && (
        <Dialog open onClose={() => setOpen(false)} size="full" title={`DEG patterns, ${analysis.name}`}>
          {access.science ? (
            <DegPatterns
              analysis={analysis}
              matrixDatasetId={matrixDatasetId}
              degSources={degSources}
              samplesDataset={samplesDataset}
              sampleCells={sampleCells}
            />
          ) : !access.loaded ? (
            <div role="status" className="p-8 text-center text-body-sm text-muted">
              Loading…
            </div>
          ) : (
            <LockedPart module="science" title={LOCKED.title} body={LOCKED.body} />
          )}
        </Dialog>
      )}
    </>
  );
}

/** Monté seulement avec le module : c'est ici, et pas avant, que la feuille d'échantillons est lue. */
function DegPatterns({
  analysis,
  matrixDatasetId,
  degSources,
  samplesDataset,
  sampleCells,
}: DegPatternsActionProps) {
  const { data: sampleConditionMap } = useSampleConditionMap(samplesDataset, {
    conditionColumn: analysis.params?.condition_column ?? null,
    sampleCells,
  });
  return (
    <DEGPatternsView
      matrixDatasetId={matrixDatasetId}
      degSources={degSources}
      sampleConditionMap={sampleConditionMap}
      label={analysis.name}
    />
  );
}
