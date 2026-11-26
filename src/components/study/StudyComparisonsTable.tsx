'use client';

/**
 * Les comparaisons d'une étude, une ligne chacune : ce que la lecture en dira, en une ligne.
 *
 * Colonnes : la comparaison (un lien vers sa lecture, épinglée à son jeu DEG), les gènes up et
 * down, leur part en barre, le processus enrichi en tête et les réplicats de chaque côté. Une case
 * par ligne : cocher fait paraître la barre de sélection, collée en bas, et son bouton `Compare`,
 * qui ne s'ouvre qu'à deux cases (`aria-disabled` en dessous, et non `disabled` : le bouton reste
 * atteignable au clavier, et sa phrase dit ce qui manque).
 *
 * **Les comptes suivent les seuils de l'étude, comme la lecture.** Aux seuils par défaut, ce sont
 * ceux de l'ingestion (`deg_up` / `deg_down`), sans requête. Resserrés, chaque ligne recompte son
 * nuage de volcano (`deriveSignificance`) : la même requête que la lecture, la même clé de cache,
 * si bien qu'ouvrir la comparaison ensuite ne refait rien.
 *
 * **Rien n'est demandé pour une ligne loin de l'écran** (`useNearViewport`) : son nuage et son
 * enrichissement attendent qu'elle approche. Celles qu'on voit à l'arrivée chargent aussitôt.
 *
 * **Le processus en tête** est la première voie de `useTopPathways`, lue dans le fichier
 * d'enrichissement que la lecture ouvrira (`findEnrichmentDataset`, la règle de
 * `useComparisonContext`) : la table et le chapitre 3 nomment la même voie. **Les réplicats**
 * viennent de la feuille d'échantillons, partagée par toutes les lignes, découpée comme l'en-tête
 * de la lecture le fait (`selectComparisonSamples`).
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { findEnrichmentDataset } from '@/components/comparison/useComparisonContext';
import { formatCount } from '@/components/reading/answers';
import { findMetadataDataset, selectComparisonSamples } from '@/hooks/useComparisonSamples';
import { useProjectDatasets, type ComparisonSummary } from '@/hooks/useProjectData';
import { useSampleConditionMap } from '@/hooks/useSampleConditionMap';
import { useTopPathways } from '@/hooks/useTopPathways';
import { useVolcanoPoints } from '@/hooks/useVisualizations';
import { deriveSignificance, isDefaultThresholds, type VolcanoThresholds } from '@/utils/volcano';
import type { Dataset } from '@/types';
import { studyComparisonHref } from './studyRoutes';
import { useNearViewport } from './useNearViewport';

export interface StudyComparisonsTableProps {
  projectId: string;
  comparisons: ComparisonSummary[];
  /** Les seuils de l'étude (`useStudyThresholds`). */
  thresholds: VolcanoThresholds;
  /** Les noms cochés, dans l'ordre où ils l'ont été ; seulement à partir de deux. */
  onCompare: (names: string[]) => void;
}

/** Deux comparaisons de deux analyses peuvent porter le même nom : la clé est le jeu ET le nom. */
const keyOf = (comparison: ComparisonSummary) => `${comparison.dataset_id}\u0000${comparison.name}`;

const EMPTY_DATASETS: Dataset[] = [];

export default function StudyComparisonsTable({
  projectId,
  comparisons,
  thresholds,
  onCompare,
}: StudyComparisonsTableProps) {
  // Les jeux de l'étude : déjà demandés par la lecture et les volets, une seule entrée de cache.
  const { data: datasets = EMPTY_DATASETS } = useProjectDatasets(projectId);
  const { data: conditionMap } = useSampleConditionMap(findMetadataDataset(datasets));

  const [ticked, setTicked] = useState<string[]>([]);
  const toggle = useCallback((key: string) => {
    setTicked((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
    );
  }, []);

  // Une ligne qui disparaît (une analyse supprimée) ne reste pas cochée en silence.
  const byKey = useMemo(() => new Map(comparisons.map((c) => [keyOf(c), c])), [comparisons]);
  const selected = ticked.filter((key) => byKey.has(key));
  const ready = selected.length >= 2;

  const compare = () => {
    if (!ready) return;
    onCompare(selected.map((key) => (byKey.get(key) as ComparisonSummary).name));
  };

  return (
    <div>
      <div className="overflow-x-auto rounded-card border border-line bg-surface">
        <table className="w-full border-collapse text-body-sm">
          {/* Le nom de la table, et les seuils auxquels ses comptes sont pris. */}
          <caption className="sr-only">
            {`Comparisons of this study, counted at padj < ${thresholds.padj}, |log2FC| > ${thresholds.logfc}`}
          </caption>
          <thead>
            <tr className="border-b border-line text-left text-caption font-medium text-muted">
              <th scope="col" className="w-10 px-3 py-2">
                <span className="sr-only">Select</span>
              </th>
              <th scope="col" className="px-3 py-2">
                Comparison
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Up
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Down
              </th>
              <th scope="col" className="hidden px-3 py-2 sm:table-cell">
                <span className="sr-only">Share up and down</span>
              </th>
              <th scope="col" className="hidden px-3 py-2 md:table-cell">
                Leading process
              </th>
              <th scope="col" className="hidden px-3 py-2 text-right sm:table-cell">
                Replicates
              </th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map((comparison) => {
              const key = keyOf(comparison);
              return (
                <ComparisonRow
                  key={key}
                  projectId={projectId}
                  comparison={comparison}
                  thresholds={thresholds}
                  enrichmentDatasetId={
                    findEnrichmentDataset(datasets, comparison.name, comparison.name)?.id
                  }
                  conditionMap={conditionMap}
                  selected={selected.includes(key)}
                  onToggle={() => toggle(key)}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      {selected.length > 0 && (
        // Collée en bas de l'écran tant que la table défile : on coche loin du haut de la page.
        <div className="sticky bottom-4 z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-md">
          <p className="text-body-sm font-medium text-primary" aria-live="polite">
            {`${selected.length} selected`}
          </p>
          <div className="flex items-center gap-3">
            {!ready && <p className="text-body-sm text-muted">Tick one more to compare</p>}
            <Button
              size="sm"
              aria-disabled={!ready}
              onClick={compare}
              className={cn(!ready && 'cursor-not-allowed opacity-50 hover:bg-accent')}
            >
              Compare
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

interface ComparisonRowProps {
  projectId: string;
  comparison: ComparisonSummary;
  thresholds: VolcanoThresholds;
  enrichmentDatasetId: string | undefined;
  conditionMap: Record<string, string> | undefined;
  selected: boolean;
  onToggle: () => void;
}

function ComparisonRow({
  projectId,
  comparison,
  thresholds,
  enrichmentDatasetId,
  conditionMap,
  selected,
  onToggle,
}: ComparisonRowProps) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  const near = useNearViewport(rowRef);
  const { counts, failed: countsFailed } = useRowCounts(comparison, thresholds, near);
  // Pas d'identifiant tant que la ligne est loin : la requête n'est pas lancée.
  const process = useTopPathways(near ? enrichmentDatasetId : undefined, comparison.name, 1);
  const replicates = useMemo(
    // Le nom brut, encodé : `selectComparisonSamples` le décode, et un « % » nu le ferait lever.
    () => replicatesOf(conditionMap, encodeURIComponent(comparison.name)),
    [conditionMap, comparison.name]
  );

  const total = counts ? counts.up + counts.down : 0;

  return (
    <tr
      ref={rowRef}
      aria-selected={selected}
      className={cn('border-b border-line last:border-b-0', selected && 'bg-plum-soft')}
    >
      <td className="px-3 py-2.5">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Select ${comparison.name}`}
          className="h-4 w-4 accent-[var(--gl-plum)]"
        />
      </td>
      <th scope="row" className="px-3 py-2.5 text-left font-medium">
        <Link
          href={studyComparisonHref(projectId, comparison)}
          className="text-primary underline-offset-4 hover:underline"
        >
          {comparison.name}
        </Link>
      </th>
      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-up">
        {counts ? formatCount(counts.up) : <Pending failed={countsFailed} />}
      </td>
      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-down">
        {counts ? formatCount(counts.down) : <Pending failed={countsFailed} />}
      </td>
      <td className="hidden px-3 py-2.5 sm:table-cell">
        {/* Décoratif : les deux chiffres à gauche disent déjà la part. */}
        <span aria-hidden className="flex h-1.5 w-24 overflow-hidden rounded-pill bg-[var(--gl-ns)]">
          {total > 0 && counts && (
            <>
              <span className="block h-full bg-up" style={{ width: `${(counts.up / total) * 100}%` }} />
              <span className="block h-full bg-down" style={{ width: `${(counts.down / total) * 100}%` }} />
            </>
          )}
        </span>
      </td>
      <td className="hidden px-3 py-2.5 text-secondary md:table-cell">
        {!enrichmentDatasetId ? (
          <span className="text-muted">None</span>
        ) : process.pathways ? (
          process.pathways[0] ? (
            // Le nom entier au survol : un terme GO dépasse souvent la colonne.
            <span className="block max-w-[16rem] truncate" title={process.pathways[0].name}>
              {process.pathways[0].name}
            </span>
          ) : (
            <span className="text-muted">None</span>
          )
        ) : (
          <Pending failed={process.isError} />
        )}
      </td>
      <td className="hidden px-3 py-2.5 text-right tabular-nums text-secondary sm:table-cell">
        {replicates ?? <span className="text-muted">—</span>}
      </td>
    </tr>
  );
}

/** Une valeur en route (« … »), ou qui n'a pas pu être lue (« — »). */
function Pending({ failed = false }: { failed?: boolean }) {
  return (
    <span className="text-muted" title={failed ? 'Could not be read' : undefined}>
      <span aria-hidden>{failed ? '—' : '…'}</span>
      <span className="sr-only">{failed ? 'Could not be read' : 'Loading'}</span>
    </span>
  );
}

/**
 * Up et down de la ligne : ceux de l'ingestion aux seuils par défaut, sinon recomptés dans le
 * nuage — demandé seulement quand la ligne est près de l'écran (`near`). `counts` vaut `null` tant
 * que le nuage n'est pas là, et `failed` dit qu'il ne viendra pas.
 */
function useRowCounts(comparison: ComparisonSummary, thresholds: VolcanoThresholds, near: boolean) {
  const tightened = !isDefaultThresholds(thresholds);
  const { data, isError } = useVolcanoPoints(
    comparison.dataset_id,
    comparison.name,
    tightened && near
  );
  const points = data?.points;
  const counts = useMemo(() => {
    if (!tightened) return { up: comparison.deg_up, down: comparison.deg_down };
    return points ? deriveSignificance(points, thresholds) : null;
  }, [tightened, comparison.deg_up, comparison.deg_down, points, thresholds]);
  return { counts, failed: tightened && isError };
}

/** « 3 vs 2 » : les échantillons de chaque côté, quand le nom se lit `A_vs_B` et que les deux en ont. */
function replicatesOf(
  conditionMap: Record<string, string> | undefined,
  encodedName: string
): string | null {
  const { conditions, conditionMap: kept } = selectComparisonSamples(conditionMap, encodedName);
  if (!conditions) return null;
  const values = Object.values(kept);
  const left = values.filter((condition) => condition === conditions.left).length;
  const right = values.filter((condition) => condition === conditions.right).length;
  return left > 0 && right > 0 ? `${left} vs ${right}` : null;
}
