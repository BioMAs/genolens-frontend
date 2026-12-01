'use client';

/**
 * Les comparaisons d'une étude, une ligne chacune : ce que la lecture en dira, en une ligne.
 *
 * Colonnes : la comparaison (un lien vers sa lecture, épinglée à son jeu DEG), les gènes up et
 * down, leur part en barre, le processus enrichi en tête et les réplicats de chaque côté. Une case
 * par ligne : cocher fait paraître la barre de sélection, collée en bas, et son bouton `Compare`,
 * qui ne s'ouvre qu'à deux cases (`aria-disabled` en dessous, et non `disabled` : le bouton reste
 * atteignable au clavier, et sa phrase dit ce qui manque). Une étude qui n'a qu'une comparaison
 * n'a ni cases ni barre : il n'y aurait rien à comparer.
 *
 * **Les comptes sont ceux de la lecture.** Chaque ligne recompte son nuage de volcano
 * (`deriveSignificance`) aux seuils propres de son analyse (`analysisThresholdsOf`) que ceux de
 * l'étude resserrent : la même règle, la même requête que la lecture, la même clé de cache, si bien
 * qu'ouvrir la comparaison ensuite ne refait rien. Jamais
 * les comptes de l'ingestion (`deg_up` / `deg_down`), qui peuvent n'avoir appliqué ni padj ni
 * log2FC : la table contredirait la lecture sous une légende qui dit le contraire. Tant que le
 * nuage n'est pas là, la ligne affiche « … » et une barre vide.
 *
 * **Rien n'est demandé pour une ligne loin de l'écran** (`useNearViewport`) : son nuage et son
 * enrichissement attendent qu'elle approche. Celles qu'on voit à l'arrivée chargent aussitôt.
 *
 * **Une ligne dont le jeu DEG appartient à une analyse** (sa métadonnée `analysis_id`) mène à la
 * lecture dans cette analyse (`/analyses/{aid}/comparisons/{nom}`), et son processus en tête est
 * cherché dans cette analyse seule (`scopeToAnalysis`) : deux analyses qui portent une comparaison
 * du même nom n'ont pas le même enrichissement.
 *
 * **Le nom de l'analyse** s'écrit à côté de chaque comparaison (et dans le nom accessible de sa
 * case) quand les lignes viennent de plusieurs analyses. Le pipeline nomme le jeu d'après la
 * comparaison : sans lui, deux relances qui portent `KO_vs_WT` donneraient deux lignes identiques.
 * Un jeu dont l'analyse a été supprimée (le serveur n'ôte que son enregistrement, ses comparaisons
 * restent) se dit « deleted analysis » ; rien de tel tant que la liste des analyses n'est pas là.
 *
 * **Le processus en tête** est la première voie de `useTopPathways`, lue dans le fichier
 * d'enrichissement que la lecture ouvrira (`findEnrichmentDataset` sur les jeux de l'analyse, la
 * règle de `useComparisonContext`) : la table et le chapitre 3 nomment la même voie. **Les réplicats**
 * viennent d'abord du contraste que l'analyse a écrit dans le jeu DEG de la ligne (`n_test` et
 * `n_ref`, `contrastOf`) : un contraste à plusieurs facteurs ne se lit pas dans son nom. À défaut
 * (une analyse ancienne) ils viennent de la feuille d'échantillons de l'analyse de la ligne, lue
 * par sa colonne de condition (ou, à plusieurs facteurs, par les cellules de sa VST), découpée
 * comme l'en-tête de la lecture le fait (`selectComparisonSamples`). Une ligne sans analyse lit la
 * première feuille de l'étude.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import {
  findEnrichmentDataset,
  scopeToAnalysis,
} from '@/components/comparison/useComparisonContext';
import { formatCount } from '@/components/reading/answers';
import { sampleGroupingOf, selectComparisonSamples } from '@/hooks/useComparisonSamples';
import { useAnalyses } from '@/hooks/useAnalyses';
import { useProjectDatasets, type ComparisonSummary } from '@/hooks/useProjectData';
import { useSampleConditionMap } from '@/hooks/useSampleConditionMap';
import { useTopPathways } from '@/hooks/useTopPathways';
import { useVolcanoPoints } from '@/hooks/useVisualizations';
import { contrastOf } from '@/lib/contrastMeta';
import {
  analysisThresholdsOf,
  deriveSignificance,
  studyThresholdsText,
  type AnalysisThresholds,
  type VolcanoThresholds,
} from '@/utils/volcano';
import type { ContrastMeta, Dataset, SelfServiceAnalysis } from '@/types';
import { analysisIdOfDataset, analysisLabel } from './analysisLabels';
import { studyComparisonHref, type ComparePick } from './studyRoutes';
import { useNearViewport } from './useNearViewport';

export interface StudyComparisonsTableProps {
  projectId: string;
  comparisons: ComparisonSummary[];
  /** Les seuils de l'étude (`useStudyThresholds`). */
  thresholds: VolcanoThresholds;
  /**
   * Les comparaisons cochées (le nom et le jeu qui la porte), dans l'ordre où elles l'ont été ;
   * seulement à partir de deux.
   */
  onCompare: (picks: ComparePick[]) => void;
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
  // Les analyses de l'étude, pour nommer celle de chaque ligne et lire ses échantillons dans sa
  // feuille : déjà demandées par la page.
  const { data: analysesData, isPending: analysesPending } = useAnalyses(projectId);
  const analyses = analysesData?.items;

  // L'analyse de chaque jeu, d'après ses métadonnées : les liens, l'enrichissement et le nom de
  // l'analyse la suivent.
  const analysisIdByDataset = useMemo(
    () => new Map(datasets.map((d) => [d.id, analysisIdOfDataset(d)])),
    [datasets]
  );
  // Le contraste que chaque jeu DEG porte, quand son analyse l'a écrit : calculé une fois par jeu,
  // pour que la ligne reçoive le même objet d'un rendu à l'autre.
  const contrastByDataset = useMemo(
    () => new Map(datasets.map((d) => [d.id, contrastOf(d)])),
    [datasets]
  );
  // Le nom de l'analyse ne s'écrit que quand les lignes viennent de plusieurs : avec une seule il
  // n'apprendrait rien. Un jeu versé à part n'a pas d'analyse ; c'est l'un des « plusieurs ».
  const severalAnalyses = useMemo(
    () => new Set(comparisons.map((c) => analysisIdByDataset.get(c.dataset_id))).size > 1,
    [comparisons, analysisIdByDataset]
  );

  const [ticked, setTicked] = useState<string[]>([]);
  const toggle = useCallback((key: string) => {
    setTicked((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
    );
  }, []);

  // Une ligne qui disparaît du résumé (un jeu retiré depuis un autre onglet, par exemple) ne reste
  // pas cochée en silence. Supprimer une analyse n'en retire aucune : le serveur n'ôte que son
  // enregistrement, ses comparaisons restent dans l'étude (voir `analysisLabels`).
  const byKey = useMemo(() => new Map(comparisons.map((c) => [keyOf(c), c])), [comparisons]);
  const selected = ticked.filter((key) => byKey.has(key));
  const ready = selected.length >= 2;
  // Comparer demande deux comparaisons : une étude qui n'en a qu'une n'offre ni case ni barre, que
  // personne ne pourrait satisfaire.
  const selectable = comparisons.length >= 2;

  const compare = () => {
    if (!ready) return;
    onCompare(
      selected.map((key) => {
        const { name, dataset_id } = byKey.get(key) as ComparisonSummary;
        return { name, datasetId: dataset_id };
      })
    );
  };

  return (
    <div>
      <div className="overflow-x-auto rounded-card border border-line bg-surface">
        <table className="w-full border-collapse text-body-sm">
          {/* Le nom de la table, et les seuils auxquels ses comptes sont pris. */}
          <caption className="sr-only">
            {`Comparisons of this study, counted at ${studyThresholdsText(thresholds)}`}
          </caption>
          <thead>
            <tr className="border-b border-line text-left text-caption font-medium text-muted">
              {selectable && (
                <th scope="col" className="w-10 px-3 py-2">
                  <span className="sr-only">Select</span>
                </th>
              )}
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
              const analysisId = analysisIdByDataset.get(comparison.dataset_id);
              return (
                <ComparisonRow
                  key={key}
                  projectId={projectId}
                  comparison={comparison}
                  analysisId={analysisId}
                  analysisName={severalAnalyses ? analysisLabel(analysisId, analyses) : undefined}
                  thresholds={thresholds}
                  enrichmentDatasetId={
                    findEnrichmentDataset(
                      scopeToAnalysis(datasets, analysisId),
                      comparison.name,
                      comparison.name
                    )?.id
                  }
                  datasets={datasets}
                  analysis={analyses?.find((a) => a.id === analysisId)}
                  // Nommée mais pas encore arrivée : la ligne n'a pas encore de feuille à lire.
                  analysisPending={analysisId !== undefined && analysesPending}
                  contrast={contrastByDataset.get(comparison.dataset_id) ?? null}
                  selectable={selectable}
                  selected={selected.includes(key)}
                  onToggle={() => toggle(key)}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      {selectable && selected.length > 0 && (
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
  /** L'analyse du jeu DEG de la ligne, quand il en a une : le lien et l'enrichissement la suivent. */
  analysisId: string | undefined;
  /**
   * Son nom, écrit à côté de la comparaison quand l'étude a plusieurs analyses (« deleted analysis »
   * si elle a été supprimée) ; `undefined` sinon, ou tant que la liste des analyses n'est pas là.
   */
  analysisName: string | undefined;
  thresholds: VolcanoThresholds;
  enrichmentDatasetId: string | undefined;
  /** Les jeux de l'étude, où se retrouvent la feuille et les cellules de l'analyse. */
  datasets: Dataset[];
  /** L'analyse de la ligne : sa feuille d'échantillons et sa colonne de condition la groupent. */
  analysis: SelfServiceAnalysis | undefined;
  /** Son identifiant est connu mais la liste des analyses n'est pas encore là. */
  analysisPending: boolean;
  /** Le contraste écrit dans le jeu DEG de la ligne, `null` pour une analyse ancienne. */
  contrast: ContrastMeta | null;
  /** Une case par ligne — seulement quand l'étude a de quoi comparer (deux comparaisons ou plus). */
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}

function ComparisonRow({
  projectId,
  comparison,
  analysisId,
  analysisName,
  thresholds,
  enrichmentDatasetId,
  datasets,
  analysis,
  analysisPending,
  contrast,
  selectable,
  selected,
  onToggle,
}: ComparisonRowProps) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  const near = useNearViewport(rowRef);
  // La règle de l'analyse de la ligne, comme la lecture la prend (`useReadingData`).
  const own = useMemo(
    () => analysisThresholdsOf(datasets.find((d) => d.id === comparison.dataset_id), analysis),
    [datasets, comparison.dataset_id, analysis]
  );
  const { counts, failed: countsFailed } = useRowCounts(comparison, thresholds, near, own);
  // Pas d'identifiant tant que la ligne est loin : la requête n'est pas lancée.
  const process = useTopPathways(near ? enrichmentDatasetId : undefined, comparison.name, 1);
  // Les échantillons de la ligne se lisent dans la feuille de SON analyse, par sa colonne (ou ses
  // cellules) : deux lignes de deux analyses n'ont pas la même feuille. Une feuille lue une seule
  // fois par analyse : la clé du cache est la feuille et la colonne.
  // Un contraste qui compte ses deux côtés se passe de la feuille : rien n'est lu pour la ligne.
  const grouping = useMemo(() => sampleGroupingOf(analysis, datasets), [analysis, datasets]);
  const { data: conditionMap } = useSampleConditionMap(
    analysisPending || countsSides(contrast) ? undefined : grouping.samplesDataset,
    grouping.options
  );
  const replicates = useMemo(
    // Le nom brut, encodé : `selectComparisonSamples` le décode, et un « % » nu le ferait lever.
    () => replicatesOf(conditionMap, encodeURIComponent(comparison.name), contrast),
    [conditionMap, comparison.name, contrast]
  );

  const total = counts ? counts.up + counts.down : 0;

  return (
    // Pas d'`aria-selected` : ce n'est pas un état de la ligne d'une table simple, et la case porte
    // déjà la sélection.
    <tr
      ref={rowRef}
      className={cn('border-b border-line last:border-b-0', selected && 'bg-plum-soft')}
    >
      {selectable && (
        <td className="px-3 py-2.5">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            aria-label={`Select ${comparison.name}${analysisName ? `, ${analysisName}` : ''}`}
            className="h-4 w-4 accent-[var(--gl-plum)]"
          />
        </td>
      )}
      <th scope="row" className="px-3 py-2.5 text-left font-medium">
        <Link
          href={studyComparisonHref(projectId, comparison, analysisId)}
          className="text-primary underline-offset-4 hover:underline"
        >
          {comparison.name}
        </Link>
        {analysisName && (
          // À côté du nom, hors du lien : deux analyses peuvent porter la même comparaison.
          <span className="block text-caption font-normal text-muted">{analysisName}</span>
        )}
      </th>
      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-up">
        {counts ? formatCount(counts.up) : <Pending failed={countsFailed} />}
      </td>
      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-down">
        {counts ? formatCount(counts.down) : <Pending failed={countsFailed} />}
      </td>
      <td className="hidden px-3 py-2.5 sm:table-cell">
        {/* Décoratif : les deux chiffres à gauche disent déjà la part. Piste seule, qui pulse, tant
            que le nuage est en route. */}
        <span
          aria-hidden
          className={cn(
            'flex h-1.5 w-24 overflow-hidden rounded-pill bg-[var(--gl-ns)]',
            !counts && !countsFailed && 'animate-pulse motion-reduce:animate-none'
          )}
        >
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
 * Up et down de la ligne, recomptés dans son nuage aux seuils propres de son analyse resserrés par
 * ceux de l'étude, comme la lecture — le nuage n'est demandé que quand la ligne est près de
 * l'écran (`near`). `counts` vaut `null` tant qu'il n'est pas là, et `failed` dit qu'il ne viendra
 * pas.
 */
function useRowCounts(
  comparison: ComparisonSummary,
  thresholds: VolcanoThresholds,
  near: boolean,
  own: AnalysisThresholds | null
) {
  const { data, isError } = useVolcanoPoints(comparison.dataset_id, comparison.name, near);
  const points = data?.points;
  const counts = useMemo(
    () => (points ? deriveSignificance(points, thresholds, own) : null),
    [points, thresholds, own]
  );
  return { counts, failed: isError };
}

/** Le contraste de l'analyse compte-t-il des échantillons des deux côtés (`n_test`, `n_ref`) ? */
function countsSides(contrast: ContrastMeta | null): contrast is ContrastMeta {
  return contrast !== null && contrast.n_test > 0 && contrast.n_ref > 0;
}

/**
 * « 3 vs 2 » : les échantillons de chaque côté. Ceux que le contraste de l'analyse compte
 * (`n_test` contre `n_ref`) quand les deux côtés en ont ; sinon, quand le nom se lit `A_vs_B` et
 * que les deux en ont, ceux de la feuille.
 */
function replicatesOf(
  conditionMap: Record<string, string> | undefined,
  encodedName: string,
  contrast: ContrastMeta | null
): string | null {
  if (countsSides(contrast)) return `${contrast.n_test} vs ${contrast.n_ref}`;
  const { conditions, conditionMap: kept } = selectComparisonSamples(conditionMap, encodedName);
  if (!conditions) return null;
  const values = Object.values(kept);
  const left = values.filter((condition) => condition === conditions.left).length;
  const right = values.filter((condition) => condition === conditions.right).length;
  return left > 0 && right > 0 ? `${left} vs ${right}` : null;
}
