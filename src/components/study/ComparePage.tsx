'use client';

/**
 * Comparer : une page pour deux comparaisons de l'étude (le nuage de contrastes) ou pour trois à
 * cinq (le Venn), à la place des pages « multi-comparison » et « contrast-scatter ».
 *
 * **Les comparaisons viennent de l'adresse.** `names` est la liste des `?c=`, `datasetIds` celle
 * des `?ds=` que la table de l'étude écrit à côté. Deux analyses d'une même étude peuvent porter
 * une comparaison du même nom : quand l'adresse nomme le jeu, la comparaison est épinglée à ce
 * jeu et à aucun autre ; sinon (un lien d'avant, qui ne porte que des noms) le premier jeu qui
 * porte le nom l'emporte. Un jeu épinglé qui ne porte pas le nom ne retombe pas sur un autre : la
 * comparaison est dite absente de l'étude, plutôt que de montrer en silence d'autres données.
 *
 * **Ce qu'on affiche dépend de leur nombre**, une fois dédoublonnées et réduites à celles que
 * l'étude connaît :
 *   - deux : les cinq chiffres (`Up in both`, `Down in both`, `Only in the first`, `Only in the
 *     second`, `Opposite directions`) puis le nuage, et deux sélecteurs pour changer de comparaison.
 *     Les chiffres et le nuage lisent la même réponse (`useContrastScatter`) : une requête ;
 *   - trois à cinq : le Venn, ouvert avec elles cochées, et son sélecteur à lui. Au-delà de cinq,
 *     seules les cinq premières comptent ;
 *   - moins de deux : les deux sélecteurs et « Pick two comparisons to compare. ». Un nom que
 *     l'étude ne connaît pas le dit dans son sélecteur.
 *
 * **Les sélecteurs écrivent l'adresse** (`router.replace`), qui reste la seule source : un lien
 * copié ouvre les mêmes comparaisons.
 *
 * **Les seuils sont ceux de l'étude** (`useStudyThresholds`), en lecture seule : ils se règlent une
 * fois par étude, dans la lecture d'une comparaison.
 *
 * **Les verrous** sont ceux des anciennes pages : deux comparaisons demandent le module
 * scientifique, trois à cinq un plan qui inclut la multi-comparaison (`require_team_plan` côté
 * serveur). Verrouillé, `LockedPart` prend la place du composant, qui n'est pas monté : rien n'est
 * demandé au serveur. Tant que le profil n'est pas arrivé, rien n'est monté ni verrouillé.
 */

import { useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { cn } from '@/lib/cn';
import ContrastScatter from '@/components/ContrastScatter';
import MultiComparisonVenn, { type ComparisonRef } from '@/components/MultiComparisonVenn';
import LockedPart, { LOCKED_COPY } from '@/components/reading/LockedPart';
import { useContrastScatter } from '@/hooks/useContrastScatter';
import { useModuleAccess } from '@/hooks/useModuleAccess';
import { useProject, useProjectDatasets } from '@/hooks/useProjectData';
import { useStudyThresholds } from '@/hooks/useStudyThresholds';
import { useUserProfile } from '@/hooks/useUserProfile';
import { buildComparisonRefs } from '@/lib/comparisonRefs';
import { canUseMultiComparison, UPGRADE_HREF } from '@/utils/plan';
import type { VolcanoThresholds } from '@/utils/volcano';
import { compareFigures } from './compareFigures';
import { compareHref } from './studyRoutes';

export interface ComparePageProps {
  projectId: string;
  /** Les noms des `?c=`, dans l'ordre. */
  names: string[];
  /** Le jeu de chaque nom (`?ds=`), de même rang ; absent ou vide pour un lien qui n'en porte pas. */
  datasetIds?: string[];
}

/** Le Venn compare deux à cinq comparaisons. */
const MAX_COMPARED = 5;

/** Un nom de l'adresse, et la comparaison de l'étude qu'il désigne — `null` si elle n'y est pas. */
interface Entry {
  name: string;
  ref: ComparisonRef | null;
}

function resolveEntries(refs: ComparisonRef[], names: string[], datasetIds: string[]): Entry[] {
  return names.map((name, index) => {
    const datasetId = datasetIds[index];
    const ref =
      refs.find(
        (r) => r.comparisonName === name && (datasetId === undefined || r.datasetId === datasetId)
      ) ?? null;
    return { name, ref };
  });
}

const NO_DATASET_IDS: string[] = [];

export default function ComparePage({ projectId, names, datasetIds = NO_DATASET_IDS }: ComparePageProps) {
  const router = useRouter();
  const { data: project } = useProject(projectId);
  const { data: datasets, isLoading, isError } = useProjectDatasets(projectId);
  const [thresholds] = useStudyThresholds(projectId);

  const refs = useMemo(() => buildComparisonRefs(datasets ?? []), [datasets]);

  const { valid, unresolved } = useMemo(() => {
    const resolved = resolveEntries(refs, names, datasetIds);
    const seen = new Set<string>();
    const kept: ComparisonRef[] = [];
    for (const { ref } of resolved) {
      if (ref && !seen.has(ref.key)) {
        seen.add(ref.key);
        kept.push(ref);
      }
    }
    return {
      valid: kept,
      unresolved: [...new Set(resolved.filter((e) => e.ref === null).map((e) => e.name))],
    };
  }, [refs, names, datasetIds]);

  if (isLoading) {
    return <div className="p-8 text-center text-body-sm text-muted">Loading…</div>;
  }
  if (isError || !datasets) {
    return <div className="p-8 text-center text-body-sm text-muted">Failed to load the study.</div>;
  }

  const compared = valid.slice(0, MAX_COMPARED);
  const mode: 'scatter' | 'venn' | 'pick' =
    compared.length === 2 ? 'scatter' : compared.length > 2 ? 'venn' : 'pick';

  // Les deux sélecteurs : les deux comparaisons quand il y en a deux ; sinon celles qu'on a, puis
  // les noms que l'étude ne connaît pas, pour le leur dire.
  const slotEntries: Entry[] = [
    ...compared.slice(0, 2).map((ref) => ({ name: ref.comparisonName, ref })),
    ...(mode === 'pick' ? unresolved.map((name) => ({ name, ref: null })) : []),
  ];
  const slots: Array<Entry | null> = [slotEntries[0] ?? null, slotEntries[1] ?? null];

  // Une adresse ne porte pas de trou : choisir le second quand le premier manque met la comparaison
  // choisie au premier rang.
  const choose = (slot: number, key: string) => {
    const chosen = refs.find((r) => r.key === key);
    if (!chosen) return;
    const next = slots.map((entry, index) => (index === slot ? chosen : (entry?.ref ?? null)));
    router.replace(
      compareHref(
        projectId,
        next
          .filter((r): r is ComparisonRef => r !== null)
          .map((r) => ({ name: r.comparisonName, datasetId: r.datasetId }))
      )
    );
  };

  return (
    <div className="page-container">
      <PageHeader
        title="Compare"
        description="Two comparisons gene by gene, or three to five as a Venn diagram."
        crumbs={
          project
            ? [
                { label: 'Projects', href: '/projects' },
                { label: project.name, href: `/projects/${projectId}` },
                { label: 'Compare' },
              ]
            : undefined
        }
        meta={
          <span
            className="text-body-sm text-secondary"
            title="Set once per study, from the Thresholds control of a comparison page."
          >
            {`Thresholds: padj < ${thresholds.padj}, |log2FC| > ${thresholds.logfc}`}
          </span>
        }
      />

      <div className="space-y-8 pb-16">
        {refs.length < 2 ? (
          <div className="rounded-card border border-dashed border-line px-6 py-10 text-center">
            <p className="text-body-sm text-secondary">
              {`Compare needs at least two comparisons, and this study has ${refs.length}.`}
            </p>
            <Link
              href={`/projects/${projectId}`}
              className={buttonClasses({ variant: 'outline', size: 'sm', className: 'mt-4' })}
            >
              Back to the study
            </Link>
          </div>
        ) : (
          <>
            {mode !== 'venn' && (
              <section aria-label="Comparisons to compare" className="space-y-3">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[0, 1].map((slot) => (
                    <ComparisonSelect
                      key={slot}
                      id={`compare-${slot === 0 ? 'first' : 'second'}`}
                      label={slot === 0 ? 'First comparison (x axis)' : 'Second comparison (y axis)'}
                      refs={refs}
                      entry={slots[slot] ?? null}
                      onChange={(key) => choose(slot, key)}
                    />
                  ))}
                </div>
                {mode === 'pick' && (
                  <p className="text-body-sm text-secondary">Pick two comparisons to compare.</p>
                )}
              </section>
            )}

            {mode !== 'pick' && unresolved.length > 0 && (
              <p className="text-body-sm text-muted">
                {`Not in this study, left out: ${unresolved.join(', ')}.`}
              </p>
            )}
            {mode === 'venn' && valid.length > MAX_COMPARED && (
              <p className="text-body-sm text-muted">
                Only the first five are compared; the Venn takes five at most.
              </p>
            )}

            {mode === 'scatter' && (
              <ScatterGate first={compared[0]} second={compared[1]} thresholds={thresholds} />
            )}
            {mode === 'venn' && (
              <VennGate
                projectId={projectId}
                refs={refs}
                compared={compared}
                thresholds={thresholds}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Un sélecteur de comparaison : toutes celles de l'étude, et ce qui manque dit dans sa première ligne. */
function ComparisonSelect({
  id,
  label,
  refs,
  entry,
  onChange,
}: {
  id: string;
  label: string;
  refs: ComparisonRef[];
  entry: Entry | null;
  onChange: (key: string) => void;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-body-sm font-medium text-primary">
        {label}
      </label>
      <select
        id={id}
        value={entry?.ref?.key ?? ''}
        onChange={(event) => onChange(event.target.value)}
        className="block w-full rounded-sm border border-strong bg-surface px-3 py-1.5 text-body-sm text-primary shadow-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
      >
        {!entry?.ref && (
          <option value="" disabled>
            {entry ? `${entry.name} is not in this study` : 'Choose a comparison'}
          </option>
        )}
        {refs.map((ref) => (
          <option key={ref.key} value={ref.key}>
            {ref.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Le verrou des deux comparaisons : le module scientifique. Le nuage n'est monté — donc rien n'est
 * demandé — que s'il est accordé.
 */
function ScatterGate({
  first,
  second,
  thresholds,
}: {
  first: ComparisonRef;
  second: ComparisonRef;
  thresholds: VolcanoThresholds;
}) {
  const access = useModuleAccess();
  if (!access.loaded) return <p className="text-body-sm text-muted">Loading…</p>;
  if (!access.science) {
    return (
      <LockedPart module="science" title={LOCKED_COPY.contrast.title} body={LOCKED_COPY.contrast.body} />
    );
  }
  return <ScatterSection first={first} second={second} thresholds={thresholds} />;
}

/**
 * Le verrou de trois à cinq : un plan qui inclut la multi-comparaison. Le Venn n'est monté que s'il
 * l'inclut ; sans lui, un lien vers les offres, car aucun module n'y répond.
 */
function VennGate({
  projectId,
  refs,
  compared,
  thresholds,
}: {
  projectId: string;
  refs: ComparisonRef[];
  compared: ComparisonRef[];
  thresholds: VolcanoThresholds;
}) {
  const { data: profile, isLoading } = useUserProfile();
  if (isLoading) return <p className="text-body-sm text-muted">Loading…</p>;
  if (!canUseMultiComparison(profile)) {
    return (
      <LockedPart upgradeHref={UPGRADE_HREF} title={LOCKED_COPY.venn.title} body={LOCKED_COPY.venn.body} />
    );
  }
  return (
    <MultiComparisonVenn
      // Un autre jeu de comparaisons dans l'adresse rouvre le Venn avec lui : la sélection initiale
      // n'est lue qu'au montage.
      key={compared.map((r) => r.key).join('|')}
      projectId={projectId}
      pathDatasetId={compared[0].datasetId}
      comparisons={refs}
      thresholds={thresholds}
      initialSelected={compared.map((r) => r.key)}
    />
  );
}

/**
 * Les cinq chiffres, puis le nuage. Les deux lisent `useContrastScatter` avec les mêmes arguments :
 * la même entrée de cache, donc une requête — le nuage dessine la réponse dont les chiffres sont
 * tirés.
 */
function ScatterSection({
  first,
  second,
  thresholds,
}: {
  first: ComparisonRef;
  second: ComparisonRef;
  thresholds: VolcanoThresholds;
}) {
  const { result } = useContrastScatter(first, second, thresholds);
  const figures = result ? compareFigures(result) : null;

  return (
    <div className="space-y-6">
      {figures && (
        // Un `dl` ne porte pas de nom accessible : c'est la section qui le porte.
        <section aria-label="How the two comparisons overlap">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <Figure label="Up in both" value={figures.upInBoth} tone="up" />
            <Figure label="Down in both" value={figures.downInBoth} tone="down" />
            <Figure label="Only in the first" value={figures.onlyFirst} />
            <Figure label="Only in the second" value={figures.onlySecond} />
            <Figure label="Opposite directions" value={figures.opposite} />
          </dl>
        </section>
      )}
      <ContrastScatter first={first} second={second} thresholds={thresholds} />
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: number; tone?: 'up' | 'down' }) {
  return (
    <div className="rounded-card border border-line bg-surface px-4 py-3">
      <dt className="text-caption text-muted">{label}</dt>
      <dd
        className={cn(
          'text-heading font-semibold tabular-nums',
          tone === 'up' ? 'text-up' : tone === 'down' ? 'text-down' : 'text-primary'
        )}
      >
        {value}
      </dd>
    </div>
  );
}
