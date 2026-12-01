'use client';

/**
 * Ce qu'on sait d'une étude au-delà de ses comparaisons, en quatre volets repliés.
 *
 * - **Samples and design** : les groupes, leurs réplicats et leurs lots (la feuille
 *   d'échantillons et la colonne de condition de chaque analyse prête ; ses cellules à plusieurs
 *   facteurs), l'ACP (ou l'UMAP, comme sur la page d'analyse) de chaque analyse prête, et
 *   les fichiers de données de l'étude avec
 *   leur type et leur état, comme l'onglet Datasets les listait, avec le lien `Upload`.
 * - **Method and quality** : un bloc par analyse prête (ses paramètres, son contrôle qualité,
 *   ce que montrait la page d'analyse, « DEG patterns » et « Delete analysis ») et, pour chaque
 *   jeu DEG, « Reprocess DEG » — parti de la lecture. Deux blocs à part : les jeux DEG d'une
 *   analyse supprimée (« From a deleted analysis » : le serveur n'ôte que l'analyse, ses jeux
 *   restent) et ceux versés hors de toute analyse (« Other results »).
 * - **Saved genes** : signets, listes de gènes et ensembles de gènes, les trois gestionnaires
 *   que le menu ⋯ du projet ouvrait.
 * - **People and activity** : les membres, au propriétaire seul comme le menu ⋯, et l'historique.
 *
 * **Rien n'est monté avant d'être ouvert.** Un volet ne rend son contenu qu'à sa première
 * ouverture, et le garde ensuite : l'ACP, l'historique et les gestionnaires ne demandent rien
 * tant qu'on ne les regarde pas, et un retraitement en cours survit à la fermeture du volet.
 */

import { useId, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Upload } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';
import { Dot } from '@/components/ui/dot';
import PCAPlot from '@/components/PCAPlot';
import UMAPPlot from '@/components/UMAPPlot';
import PreprocessingResults from '@/components/analyses/PreprocessingResults';
import BookmarkManager from '@/components/BookmarkManager';
import GeneListManager from '@/components/GeneListManager';
import CustomGeneSetManager from '@/components/CustomGeneSetManager';
import ProjectHistory from '@/components/ProjectHistory';
import { useAnalyses } from '@/hooks/useAnalyses';
import { sampleGroupingOf, type SampleGrouping } from '@/hooks/useComparisonSamples';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useModuleAccess } from '@/hooks/useModuleAccess';
import {
  useProjectDatasets,
  useProjectSummary,
  type ComparisonSummary,
} from '@/hooks/useProjectData';
import { useProjectPermissions } from '@/hooks/useProjectPermissions';
import {
  DatasetStatus,
  DatasetType,
  SelfServiceAnalysisStatus,
  type Dataset,
  type SelfServiceAnalysis,
} from '@/types';
import AnalysisParameters from './AnalysisParameters';
import DegPatternsAction from './DegPatternsAction';
import DeleteAnalysisButton from './DeleteAnalysisButton';
import ReprocessDegAction from './ReprocessDegAction';
import StudyMembers from './StudyMembers';
import SampleCorrelation from './SampleCorrelation';
import {
  analysisDegSources,
  belongsToAnalysis,
  patternsMatrixOf,
  qcReportOf,
  sampleCellsOf,
  samplesDatasetOf,
  vstDatasetOf,
} from './analysisQuality';
import { isFromDeletedAnalysis } from './analysisLabels';
import { useSampleDesign } from './useSampleDesign';

/** La raison du verrou des ensembles de gènes : celle que le menu ⋯ donnait. */
const SCIENCE_LOCKED_HINT = 'Scientific tools add-on — ask an admin to enable it.';

const EMPTY_DATASETS: Dataset[] = [];
const EMPTY_ANALYSES: SelfServiceAnalysis[] = [];
const EMPTY_COMPARISONS: ComparisonSummary[] = [];

/** Les fichiers de données de l'étude, au sens de l'onglet Datasets : matrice et métadonnées. */
const SOURCE_TYPES: ReadonlySet<DatasetType> = new Set([
  DatasetType.MATRIX,
  DatasetType.METADATA_SAMPLE,
  DatasetType.METADATA_CONTRAST,
]);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function StudyPanels({ projectId }: { projectId: string }) {
  // Déjà demandés par la page : une seule entrée de cache chacun.
  const { data: datasets = EMPTY_DATASETS } = useProjectDatasets(projectId);
  const { data: analysesData } = useAnalyses(projectId);
  const analyses = analysesData?.items ?? EMPTY_ANALYSES;

  const readyAnalyses = useMemo(
    () => analyses.filter((a) => a.status === SelfServiceAnalysisStatus.DONE),
    [analyses]
  );
  const files = useMemo(() => datasets.filter((d) => SOURCE_TYPES.has(d.type)), [datasets]);

  return (
    <section aria-label="About this study" className="space-y-3">
      <StudyPanel title="Samples and design" hint={plural(files.length, 'data file', 'data files')}>
        <SamplesAndDesign
          projectId={projectId}
          datasets={datasets}
          analyses={readyAnalyses}
          files={files}
        />
      </StudyPanel>
      <StudyPanel
        title="Method and quality"
        hint={plural(readyAnalyses.length, 'analysis', 'analyses')}
      >
        <MethodAndQuality
          projectId={projectId}
          datasets={datasets}
          analyses={readyAnalyses}
          allAnalyses={analysesData?.items}
        />
      </StudyPanel>
      <StudyPanel title="Saved genes" hint="Bookmarks, gene lists, gene sets">
        <SavedGenes projectId={projectId} />
      </StudyPanel>
      <StudyPanel title="People and activity" hint="Members, history">
        <PeopleAndActivity projectId={projectId} />
      </StudyPanel>
    </section>
  );
}

/** Un volet replié, dont le contenu n'est monté qu'à la première ouverture. */
function StudyPanel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="group rounded-card border border-line bg-surface"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 rounded-card px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gl-focus)]">
        <span className="text-body font-semibold text-primary">{title}</span>
        {hint && <span className="text-body-sm text-muted">{hint}</span>}
      </summary>
      {opened && <div className="border-t border-line px-4 py-5">{children}</div>}
    </details>
  );
}

/** Un sous-titre de volet, et ce qu'il annonce. */
function PanelSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={headingId} className="text-body-sm font-semibold text-primary">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

// ── Samples and design ──────────────────────────────────────────────────────────────

function SamplesAndDesign({
  projectId,
  datasets,
  analyses,
  files,
}: {
  projectId: string;
  datasets: Dataset[];
  analyses: SelfServiceAnalysis[];
  files: Dataset[];
}) {
  const { canManageData } = useProjectPermissions(projectId);
  const pcas = analyses
    .map((analysis) => ({
      analysis,
      vst: vstDatasetOf(analysis, datasets),
      samples: samplesDatasetOf(analysis, datasets),
    }))
    .filter((entry): entry is typeof entry & { vst: Dataset } => entry.vst !== undefined);

  return (
    <div className="space-y-8">
      <PanelSection title="Groups">
        <SampleGroups datasets={datasets} analyses={analyses} />
      </PanelSection>

      {pcas.length > 0 && (
        <PanelSection title="Sample structure">
          {pcas.map(({ analysis, vst, samples }) => (
            <SampleStructure key={analysis.id} analysis={analysis} vst={vst} samples={samples} />
          ))}
        </PanelSection>
      )}

      <PanelSection
        title="Data files"
        action={
          canManageData ? (
            <Link href={newAnalysisHref(projectId)} className={buttonClasses({ variant: 'outline', size: 'sm' })}>
              <Upload className="h-3.5 w-3.5" aria-hidden /> Upload
            </Link>
          ) : null
        }
      >
        {files.length === 0 ? (
          <p className="text-body-sm text-muted">No data file uploaded yet.</p>
        ) : (
          <ul aria-label="Data files" className="divide-y divide-[var(--gl-rule)]">
            {files.map((file) => (
              <li key={file.id} className="flex items-center justify-between gap-4 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-medium text-primary" title={file.name}>
                    {file.name}
                  </span>
                  <span className="block text-caption text-muted">{file.type}</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2 text-caption text-secondary">
                  <Dot variant={dotOf(file.status)} size={7} /> {file.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </div>
  );
}

const PROJECTIONS = [
  { value: 'pca', label: 'PCA' },
  { value: 'umap', label: 'UMAP' },
] as const;

/**
 * La structure des échantillons d'une analyse : l'ACP de sa matrice normalisée, ou son UMAP,
 * comme la page d'analyse les proposait. L'UMAP, calculée à la demande, n'est montée que choisie.
 */
function SampleStructure({
  analysis,
  vst,
  samples,
}: {
  analysis: SelfServiceAnalysis;
  vst: Dataset;
  samples: Dataset | undefined;
}) {
  const [projection, setProjection] = useState<'pca' | 'umap'>('pca');
  return (
    <figure className="space-y-2">
      <div
        role="group"
        aria-label={`Projection, ${analysis.name}`}
        className="inline-flex gap-1 rounded-control border border-line p-1"
      >
        {PROJECTIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={projection === value}
            onClick={() => setProjection(value)}
            className={cn(
              'rounded-control px-2.5 py-1 text-caption font-semibold',
              projection === value ? 'bg-plum-soft text-plum' : 'text-secondary hover:bg-hover'
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {projection === 'pca' ? (
        <PCAPlot dataset={vst} metadataDataset={samples} />
      ) : (
        <UMAPPlot dataset={vst} metadataDataset={samples} />
      )}
      <figcaption className="text-caption text-muted">
        {`${analysis.name}: samples placed by their normalized expression, before any test. Samples of one group should sit together.`}
      </figcaption>
    </figure>
  );
}

function dotOf(status: DatasetStatus) {
  if (status === DatasetStatus.READY) return 'ready';
  if (status === DatasetStatus.PROCESSING) return 'processing';
  if (status === DatasetStatus.FAILED) return 'failed';
  return 'pending';
}

/** Un tableau de groupes : la feuille (et la colonne) d'une ou de plusieurs analyses qui la lisent pareil. */
interface GroupBlock {
  key: string;
  /** Les analyses qui groupent l'étude ainsi ; vide quand l'étude n'en a aucune de prête. */
  names: string[];
  grouping: SampleGrouping;
}

/**
 * Les tableaux de groupes d'une étude : un par façon de grouper ses échantillons. Chaque analyse
 * prête lit sa feuille et sa colonne de condition (ou, à plusieurs facteurs, ses cellules) ; deux
 * analyses qui lisent la même feuille par la même colonne ont les mêmes groupes, un seul tableau
 * les nomme. Sans analyse prête, c'est la première feuille de l'étude.
 */
function groupBlocks(analyses: SelfServiceAnalysis[], datasets: Dataset[]): GroupBlock[] {
  if (analyses.length === 0) {
    return [{ key: 'study', names: [], grouping: sampleGroupingOf(undefined, datasets) }];
  }
  const blocks = new Map<string, GroupBlock>();
  for (const analysis of analyses) {
    const grouping = sampleGroupingOf(analysis, datasets);
    const { conditionColumn, sampleCells } = grouping.options;
    // Les cellules sont celles d'une analyse : jamais partagées. Une analyse qui ne nomme pas sa
    // colonne lit celle que la feuille désigne (`column_mapping.condition`, sinon `condition`) : la
    // même que celle qui la nomme, d'où la clé sur la colonne lue, pas sur ce qui est enregistré.
    const key = sampleCells
      ? `cells:${analysis.id}`
      : `${grouping.samplesDataset?.id ?? ''}|${(
          conditionColumn || grouping.samplesDataset?.column_mapping?.condition || 'condition'
        ).toLowerCase()}`;
    const block = blocks.get(key);
    if (block) block.names.push(analysis.name);
    else blocks.set(key, { key, names: [analysis.name], grouping });
  }
  return [...blocks.values()];
}

/** Les groupes de la feuille d'échantillons : réplicats et, quand la feuille en a, lots. */
function SampleGroups({ datasets, analyses }: { datasets: Dataset[]; analyses: SelfServiceAnalysis[] }) {
  const blocks = useMemo(() => groupBlocks(analyses, datasets), [analyses, datasets]);
  if (blocks.length === 1) return <SampleGroupsTable grouping={blocks[0].grouping} caption="Sample groups" />;
  return (
    <div className="space-y-6">
      {blocks.map(({ key, names, grouping }) => {
        const label = names.join(', ');
        return (
          <div key={key} className="space-y-2">
            <h4 className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">{label}</h4>
            <SampleGroupsTable grouping={grouping} caption={`Sample groups, ${label}`} />
          </div>
        );
      })}
    </div>
  );
}

function SampleGroupsTable({ grouping, caption }: { grouping: SampleGrouping; caption: string }) {
  const { samplesDataset: sheet, options } = grouping;
  const { data: design, isLoading, isError } = useSampleDesign(sheet, options);

  if (!sheet && !options.sampleCells) {
    return <p className="text-body-sm text-muted">No sample sheet in this study.</p>;
  }
  if (isError) return <p className="text-body-sm text-muted">The sample sheet could not be read.</p>;
  if (isLoading || !design) return <p className="text-body-sm text-muted">Reading the sample sheet…</p>;
  if (design.groups.length === 0) {
    return <p className="text-body-sm text-muted">The sample sheet names no group.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-xl border-collapse text-body-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-left text-caption font-medium text-muted">
            <th scope="col" className="py-2 pr-4">
              Group
            </th>
            <th scope="col" className="py-2 pr-4 text-right">
              Samples
            </th>
            {design.hasBatch && (
              <th scope="col" className="py-2">
                Batches
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {design.groups.map((group) => (
            <tr key={group.condition} className="border-b border-line last:border-b-0">
              <td className="py-2 pr-4 text-primary">{group.condition}</td>
              <td className="py-2 pr-4 text-right tabular-nums text-secondary">{group.samples}</td>
              {design.hasBatch && (
                <td className="py-2 text-secondary">{group.batches.join(', ') || '—'}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Method and quality ──────────────────────────────────────────────────────────────

function MethodAndQuality({
  projectId,
  datasets,
  analyses,
  allAnalyses,
}: {
  projectId: string;
  datasets: Dataset[];
  /** Les analyses prêtes : un bloc chacune. */
  analyses: SelfServiceAnalysis[];
  /** Toutes les analyses de l'étude, quel que soit leur état ; `undefined` tant qu'on ne les connaît pas. */
  allAnalyses: SelfServiceAnalysis[] | undefined;
}) {
  const { data: summary } = useProjectSummary(projectId);

  // Les jeux DEG de l'étude : ceux qui portent ses comparaisons, une fois chacun.
  const degDatasets = useMemo(() => {
    const ids = new Set((summary?.comparisons ?? []).map((c) => c.dataset_id));
    return datasets.filter((d) => ids.has(d.id));
  }, [summary?.comparisons, datasets]);

  const blocks = analyses.map((analysis) => ({
    analysis,
    degs: degDatasets.filter((d) => belongsToAnalysis(d, analysis)),
  }));
  const claimed = new Set(blocks.flatMap(({ degs }) => degs.map((d) => d.id)));
  const unclaimed = degDatasets.filter((d) => !claimed.has(d.id));
  // Supprimer une analyse n'ôte que son enregistrement : ses jeux DEG restent, avec un
  // `analysis_id` qui ne désigne plus personne. Ils ne sont pas « hors de toute analyse » — ils
  // viennent d'une analyse qui n'existe plus. Seule la liste de toutes les analyses (et non des
  // prêtes : une analyse en cours existe) le dit, et seulement une fois arrivée.
  const fromDeleted = unclaimed.filter((d) => isFromDeletedAnalysis(d, allAnalyses));
  const others = unclaimed.filter((d) => !fromDeleted.includes(d));

  if (blocks.length === 0 && fromDeleted.length === 0 && others.length === 0) {
    return <p className="text-body-sm text-muted">No analysis has finished in this study yet.</p>;
  }

  return (
    <div className="space-y-12">
      {blocks.map(({ analysis, degs }) => (
        <AnalysisMethod
          key={analysis.id}
          projectId={projectId}
          analysis={analysis}
          datasets={datasets}
          comparisons={summary?.comparisons ?? EMPTY_COMPARISONS}
          degs={degs}
        />
      ))}
      {fromDeleted.length > 0 && (
        <PanelSection title="From a deleted analysis">
          <p className="text-body-sm text-secondary">
            Differential expression files whose analysis was deleted. Their comparisons stay in the study.
          </p>
          <ReprocessList projectId={projectId} degs={fromDeleted} />
        </PanelSection>
      )}
      {others.length > 0 && (
        <PanelSection title="Other results">
          <p className="text-body-sm text-secondary">
            Differential expression files added to the study outside an analysis.
          </p>
          <ReprocessList projectId={projectId} degs={others} />
        </PanelSection>
      )}
    </div>
  );
}

/**
 * Une analyse prête : ses paramètres, sa qualité, la corrélation de ses échantillons (sur sa VST,
 * quand elle en a une de prête), ses jeux DEG, et deux actions — « DEG patterns » (quand
 * l'analyse a une matrice et au moins une comparaison, comme sur sa page ; sur sa VST d'abord,
 * `patternsMatrixOf`) et « Delete analysis » (à qui le serveur l'accorde). Ce que sa page et sa
 * carte offraient.
 */
function AnalysisMethod({
  projectId,
  analysis,
  datasets,
  comparisons,
  degs,
}: {
  projectId: string;
  analysis: SelfServiceAnalysis;
  datasets: Dataset[];
  comparisons: ComparisonSummary[];
  degs: Dataset[];
}) {
  const matrix = patternsMatrixOf(analysis, datasets);
  const vst = vstDatasetOf(analysis, datasets);
  const samplesDataset = samplesDatasetOf(analysis, datasets);
  const sampleCells = sampleCellsOf(analysis, datasets);
  const degSources = analysisDegSources(analysis, comparisons, datasets);
  return (
    <PanelSection
      title={analysis.name}
      action={
        <span className="flex flex-wrap items-center gap-3">
          {matrix && degSources.length > 0 && (
            <DegPatternsAction
              analysis={analysis}
              matrixDatasetId={matrix.id}
              degSources={degSources}
              samplesDataset={samplesDataset}
              sampleCells={sampleCells}
            />
          )}
          <DeleteAnalysisButton analysis={analysis} projectId={projectId} />
        </span>
      }
    >
      <p className="text-caption text-muted">
        {`Run on ${new Date(analysis.created_at).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })}`}
      </p>
      <div className="space-y-2">
        <h4 className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">Parameters</h4>
        <AnalysisParameters
          analysis={analysis}
          // Les jeux DEG de l'analyse, lus dans la liste de l'étude (déjà là) : ils disent le modèle.
          degDatasets={datasets.filter((d) => d.type === DatasetType.DEG && belongsToAnalysis(d, analysis))}
        />
      </div>
      <div className="space-y-2">
        <h4 className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">Quality</h4>
        <PreprocessingResults qcReport={qcReportOf(analysis, datasets)} params={analysis.params} />
      </div>
      {vst?.status === DatasetStatus.READY && (
        <div className="space-y-2">
          <h4 className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">
            Sample correlation
          </h4>
          <SampleCorrelation
            analysis={analysis}
            vst={vst}
            samplesDataset={samplesDataset}
            sampleCells={sampleCells}
          />
        </div>
      )}
      {degs.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">
            Differential expression
          </h4>
          <ReprocessList projectId={projectId} degs={degs} />
        </div>
      )}
    </PanelSection>
  );
}

function ReprocessList({ projectId, degs }: { projectId: string; degs: Dataset[] }) {
  return (
    <ul className="divide-y divide-[var(--gl-rule)]">
      {degs.map((dataset) => (
        <ReprocessDegAction key={dataset.id} dataset={dataset} projectId={projectId} />
      ))}
    </ul>
  );
}

// ── Saved genes ─────────────────────────────────────────────────────────────────────

/**
 * Le verrou des ensembles de gènes est celui de la lecture et de « DEG patterns »
 * (`useModuleAccess().science`, que les rôles d'administration contournent) : une seule règle.
 * Rien tant que le profil n'est pas arrivé, pour ne pas montrer un verrou à qui a le module.
 */
function SavedGenes({ projectId }: { projectId: string }) {
  const access = useModuleAccess();
  return (
    <div className="space-y-8">
      <PanelSection title="Bookmarks">
        <BookmarkManager projectId={projectId} />
      </PanelSection>
      <PanelSection title="Gene lists">
        <GeneListManager projectId={projectId} />
      </PanelSection>
      <PanelSection title="Custom gene sets">
        {access.science ? (
          <CustomGeneSetManager projectId={projectId} />
        ) : access.loaded ? (
          <p className="text-body-sm text-muted">{SCIENCE_LOCKED_HINT}</p>
        ) : null}
      </PanelSection>
    </div>
  );
}

// ── People and activity ─────────────────────────────────────────────────────────────

function PeopleAndActivity({ projectId }: { projectId: string }) {
  const { data: summary } = useProjectSummary(projectId);
  const { user } = useCurrentUser();
  const { isOwner } = useProjectPermissions(projectId);
  const project = summary?.project;

  return (
    <div className="space-y-8">
      {/* Au propriétaire seul, comme l'entrée « Members » du menu ⋯. */}
      {isOwner && project && user && (
        <PanelSection title="Members">
          <StudyMembers
            projectId={projectId}
            projectOwnerId={project.owner_id}
            currentUserId={user.id}
            headingLevel="h4"
          />
        </PanelSection>
      )}
      <PanelSection title="History">
        <ProjectHistory projectId={projectId} />
      </PanelSection>
    </div>
  );
}
