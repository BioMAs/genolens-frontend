'use client';

import { useMemo, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { Dataset, Project } from '@/types';
import type { ComparisonContext } from '@/components/comparison/useComparisonContext';
import type { ModuleAccess } from '@/hooks/useModuleAccess';
import type { ModuleId } from '@/components/modules/ModuleSelector';
import {
  DEG_EXPORT_COLUMNS,
  downloadDegStats,
  fetchAllDegGenes,
  toDegExportRow,
} from '@/hooks/useDegGenes';
import { useFocusedTerm, useSelection, useThresholds } from '@/contexts/ComparisonSelectionContext';
import VolcanoPanel from '@/components/comparison/explorer/VolcanoPanel';
import SelectionCard from '@/components/comparison/explorer/SelectionCard';
import ThresholdControl from '@/components/comparison/explorer/ThresholdControl';
import HeatmapSection from '@/components/comparison/explorer/HeatmapSection';
import { degHeatmapPlan } from '@/components/heatmap/degHeatmapPlan';
import NoMatrix from '@/components/comparison/NoMatrix';
import DEGTable from '@/components/DEGTable';
import ExportMenu from '@/components/ExportMenu';
import MethodStatsPanel from '@/components/MethodStatsPanel';
import StringEnrichmentPanel from '@/components/integrations/StringEnrichmentPanel';
import CustomVisualizationPanel from '@/components/CustomVisualizationPanel';
import GOEnrichmentAnalysis from '@/components/GOEnrichmentAnalysis';
import GSEAAnalysis from '@/components/GSEAAnalysis';
import PPINetworkSection from '@/components/network/PPINetworkSection';
import DrugDiscoveryComparisonPanel from '@/components/tools/dd/DrugDiscoveryComparisonPanel';
import CosmOmicsPanel from '@/components/cosmomics/CosmOmicsPanel';
import SignatureScorePanel from '@/components/SignatureScorePanel';
import ReportCustomizationPanel from '@/components/report/ReportCustomizationPanel';
import LockedPart, { LOCKED_COPY } from './LockedPart';
import type { FocusKind } from './readingRoutes';

/**
 * Ce que la vue agrandie sait de la comparaison : ce que `useComparisonContext` a résolu, réduit à
 * ce que les modules lisent, plus `projectId` et la carte échantillon → condition.
 *
 * `ReadingPage` la construit une fois. Un `degDataset` et un `project` définis : la page ne monte
 * pas la lecture tant que la comparaison n'est pas résolue. `sampleConditionMap` est
 * `samples.conditionMap`, passée à part parce que c'est sous ce nom que les modules la reçoivent.
 * Le retraitement DEG n'y est plus : il vit dans le volet « Method and quality » de l'étude.
 *
 * L'analyse, son contrat (`contrast`) et les jeux de l'étude ne servent qu'à la heatmap, qui y lit
 * la VST de l'analyse et ses seuils (`degHeatmapPlan`). Absents, elle garde son ancienne règle.
 */
export interface FocusContext
  extends Pick<
      ComparisonContext,
      'enrichmentDataset' | 'matrixDataset' | 'actualComparisonName' | 'samples' | 'geneMap'
    >,
    Partial<Pick<ComparisonContext, 'analysis' | 'analysisPending' | 'contrast' | 'datasets'>> {
  projectId: string;
  project: Project;
  degDataset: Dataset;
  sampleConditionMap: Record<string, string>;
}

/** Le titre de chaque vue ; la boîte y ajoute le nom de la comparaison. */
export const FOCUS_TITLES: Record<FocusKind, string> = {
  volcano: 'Volcano',
  table: 'Genes',
  heatmap: 'Heatmap',
  methods: 'Methods',
  lookup: 'Database lookup',
  charts: 'Charts',
  processes: 'Processes',
  gsea: 'GSEA',
  network: 'Interaction network',
  targets: 'Drug targets',
  claims: 'Skin claims',
  phyto: 'Phyto & positioning',
  signature: 'Signature score',
  report: 'Report layout',
};

interface FocusView {
  /**
   * Le module que le plan doit inclure : le drapeau d'`access` à lire, le module à demander, et le
   * texte du bloc verrouillé. Absent pour une vue qu'aucun module ne garde.
   */
  lock?: {
    flag: 'science' | 'targets' | 'skin' | 'report';
    module: ModuleId;
    copy: keyof typeof LOCKED_COPY;
  };
  render: (context: FocusContext) => ReactNode;
}

/**
 * Les mêmes listes que `ComparisonDetail` passait à ses panneaux : un échantillon absent est
 * `undefined`, pas un tableau vide, que les panneaux traiteraient comme « aucun échantillon ».
 * Exportées : la fiche d'un gène câble `GeneDetailCard` avec les mêmes listes que le volcano.
 */
export const sampleIdsOf = ({ samples }: FocusContext) =>
  samples.sampleIds.length > 0 ? samples.sampleIds : undefined;
export const conditionsOf = ({ sampleConditionMap }: FocusContext) =>
  Object.keys(sampleConditionMap).length > 0 ? sampleConditionMap : undefined;
/**
 * The two groups of the comparison, `[test, reference]`, when its samples name them: the side
 * labels of the contrast metadata, which `conditionsOf` is keyed by. A multi-factor name such as
 * `expo_vs_ctrl_at_T6` does not read as `A_vs_B`. Absent, the gene card reads its comparison name.
 */
export const conditionPairOf = ({ samples }: FocusContext): [string, string] | undefined =>
  samples.conditions ? [samples.conditions.left, samples.conditions.right] : undefined;

/**
 * Le tableau des gènes et ses deux exports, comme l'ancien panneau d'exports : tous les DEG au
 * seuil courant, et les p-values de chaque méthode.
 */
function TableView({ context }: { context: FocusContext }) {
  const { degDataset, actualComparisonName } = context;
  const thresholds = useThresholds();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-secondary">
          Every differentially expressed gene of this comparison at the current thresholds (padj &lt;{' '}
          {thresholds.padj}, |log2FC| &gt; {thresholds.logfc}).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu
            fetchData={async () =>
              (await fetchAllDegGenes(degDataset.id, actualComparisonName, thresholds)).map(
                toDegExportRow
              )
            }
            filename={`${actualComparisonName}_all_DEGs`}
            formats={['csv', 'json']}
            csvColumns={DEG_EXPORT_COLUMNS}
            variant="outline"
            size="sm"
          />
          <button
            type="button"
            className={buttonClasses({ variant: 'outline', size: 'sm' })}
            onClick={() => downloadDegStats(degDataset.id, actualComparisonName)}
          >
            <Download className="h-4 w-4" aria-hidden />
            Per-method p-values (.csv)
          </button>
        </div>
      </div>
      {/* Pas d'`overflow-hidden` : il rognerait les menus « Columns » et d'export du tableau. */}
      <div className="rounded-control bg-surface">
        <DEGTable dataset={degDataset} comparisonName={actualComparisonName} />
      </div>
    </div>
  );
}

/**
 * Les statistiques par méthode. Le retraitement DEG qu'elle portait au-dessus est parti dans le
 * volet « Method and quality » de l'étude (lot 4) : un recalcul rare et long appartient à la
 * méthode de l'étude, pas à la lecture d'une comparaison.
 */
function MethodsView({ context }: { context: FocusContext }) {
  const { degDataset, actualComparisonName } = context;
  return <MethodStatsPanel datasetId={degDataset.id} comparisonName={actualComparisonName} />;
}

/**
 * Le score de signature, ouvert sur la voie que le lecteur regardait, s'il y en avait une.
 *
 * La voie regardée, d'abord : la fiche du processus est encore là. Sinon la sélection que « Select
 * these genes » a faite d'après une voie (`source: 'pathway'`, nommée d'après elle) : la fiche se
 * ferme à ce geste et lâche la voie, mais la sélection survit à la fermeture du volcano. Sans elle
 * le chemin « voie → score de signature » serait perdu. Toute autre sélection (un lasso, un clic)
 * ne préremplit rien.
 */
function SignatureView({ context, matrixDataset }: { context: FocusContext; matrixDataset: Dataset }) {
  const focusedTerm = useFocusedTerm();
  const selection = useSelection();
  const seed =
    focusedTerm ??
    (selection.source === 'pathway' && selection.genes.length > 0
      ? { genes: selection.genes, name: selection.label }
      : null);
  return (
    <SignatureScorePanel
      projectId={context.projectId}
      matrixDatasetId={matrixDataset.id}
      samples={sampleIdsOf(context)}
      sampleConditionMap={conditionsOf(context)}
      initialGenes={seed?.genes}
      initialLabel={seed?.name}
    />
  );
}

const EMPTY_DATASETS: Dataset[] = [];

/**
 * La heatmap des DEG : sur la VST de l'analyse, comme le pipeline SciLicium, quand elle en a une
 * (`degHeatmapPlan`), sinon sur la matrice qu'elle a toujours lue. Tant que l'analyse n'est pas
 * arrivée, ni l'une ni l'autre : la matrice de repli serait demandée, puis remplacée.
 *
 * Le plan est mémorisé : ses listes d'échantillons sont des dépendances de la requête de la
 * heatmap, et un nouveau tableau à chaque rendu la relancerait.
 */
function HeatmapView({ context }: { context: FocusContext }) {
  const { degDataset, analysis, analysisPending, contrast, samples, matrixDataset } = context;
  const datasets = context.datasets ?? EMPTY_DATASETS;
  const plan = useMemo(
    () =>
      degHeatmapPlan({
        degDataset,
        analysis,
        datasets,
        contrast,
        samples,
        fallbackMatrix: matrixDataset,
      }),
    [degDataset, analysis, datasets, contrast, samples, matrixDataset]
  );

  if (analysisPending) {
    return (
      <div role="status" className="p-8 text-center text-body-sm text-muted">
        Loading…
      </div>
    );
  }
  if (!plan) return <NoMatrix purpose="Clustering" />;
  return (
    <HeatmapSection
      degDataset={degDataset}
      matrixDataset={plan.matrix}
      comparisonName={context.actualComparisonName}
      sampleIds={plan.sampleIds}
      sampleConditionMap={plan.sampleConditionMap}
      topDegs={plan.selection}
    />
  );
}

/**
 * Une vue → un composant existant, monté avec les propriétés que `ComparisonDetail` lui donnait.
 * Aucune logique de module n'est recopiée ici : la table ne fait que choisir et câbler.
 *
 * `actualComparisonName` partout, jamais le nom de l'URL : c'est la clé stockée, celle que porte
 * `deg_genes.comparison_name`.
 */
export const FOCUS_VIEWS: Record<FocusKind, FocusView> = {
  // La carte de sélection à côté du nuage, comme dans l'ancien Explore : un gène ou une voie
  // cliqués dans la page y arrivent décrits, avec ses outils (fiche, liste, export).
  volcano: {
    render: (context) => (
      <div className="space-y-4">
        <ThresholdControl />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <VolcanoPanel dataset={context.degDataset} comparisonName={context.actualComparisonName} />
          <SelectionCard
            dataset={context.degDataset}
            comparisonName={context.actualComparisonName}
            matrixDataset={context.matrixDataset}
            enrichmentDataset={context.enrichmentDataset}
            sampleIds={sampleIdsOf(context)}
            conditionBySample={conditionsOf(context)}
            conditions={conditionPairOf(context)}
            geneNameMap={context.geneMap.nameByGene}
          />
        </div>
      </div>
    ),
  },
  table: {
    render: (context) => <TableView context={context} />,
  },
  heatmap: {
    render: (context) => <HeatmapView context={context} />,
  },
  methods: {
    render: (context) => <MethodsView context={context} />,
  },
  lookup: {
    render: () => <StringEnrichmentPanel />,
  },
  charts: {
    render: ({ degDataset, actualComparisonName, matrixDataset, geneMap }) =>
      matrixDataset ? (
        <CustomVisualizationPanel
          datasetId={degDataset.id}
          comparisonName={actualComparisonName}
          allGenes={geneMap.genes}
        />
      ) : (
        <NoMatrix purpose="Free-form charts" />
      ),
  },
  processes: {
    render: ({ degDataset, enrichmentDataset, actualComparisonName }) => (
      <GOEnrichmentAnalysis
        dataset={degDataset}
        enrichmentDataset={enrichmentDataset}
        comparisonName={actualComparisonName}
      />
    ),
  },
  gsea: {
    lock: { flag: 'science', module: 'science', copy: 'gsea' },
    render: ({ degDataset, actualComparisonName }) => (
      <GSEAAnalysis dataset={degDataset} comparisonName={actualComparisonName} />
    ),
  },
  network: {
    render: ({ degDataset, actualComparisonName, geneMap, project }) => (
      <PPINetworkSection
        dataset={degDataset}
        comparisonName={actualComparisonName}
        geneNameMap={geneMap.nameByGene}
        projectSpecies={project.species}
      />
    ),
  },
  targets: {
    lock: { flag: 'targets', module: 'drugdiscovery', copy: 'targets' },
    render: ({ degDataset, actualComparisonName }) => (
      <DrugDiscoveryComparisonPanel datasetId={degDataset.id} comparisonName={actualComparisonName} />
    ),
  },
  claims: {
    lock: { flag: 'skin', module: 'claim', copy: 'claims' },
    render: ({ degDataset, actualComparisonName }) => (
      <CosmOmicsPanel datasetId={degDataset.id} comparisonName={actualComparisonName} />
    ),
  },
  phyto: {
    lock: { flag: 'skin', module: 'claim', copy: 'claims' },
    render: ({ degDataset, actualComparisonName }) => (
      <CosmOmicsPanel datasetId={degDataset.id} comparisonName={actualComparisonName} initialTab="phyto" />
    ),
  },
  signature: {
    lock: { flag: 'science', module: 'science', copy: 'signature' },
    render: (context) =>
      context.matrixDataset ? (
        <SignatureView context={context} matrixDataset={context.matrixDataset} />
      ) : (
        <NoMatrix purpose="Signature scoring" />
      ),
  },
  // L'éditeur de mise en page du rapport, tel que l'onglet « Report » de l'ancienne page le
  // montait : sans propriété, il lit et écrit les réglages du compte.
  report: {
    lock: { flag: 'report', module: 'reporting', copy: 'report' },
    render: () => <ReportCustomizationPanel />,
  },
};

interface FocusDialogProps {
  /** La vue ouverte, ou `null` quand aucune ne l'est. */
  kind: FocusKind | null;
  context: FocusContext;
  access: ModuleAccess;
  onClose: () => void;
}

/**
 * La vue agrandie : un module de la comparaison, en plein écran, au-dessus de la lecture.
 *
 * Les treize vues montent les composants de l'ancienne page, inchangés. Seule règle propre à ce
 * fichier : le verrou. Une vue que le plan n'inclut pas rend `LockedPart` **à la place** du
 * module, qui n'est donc pas monté — ni demandé au serveur, ni rendu, même flouté. Et tant que le
 * profil n'est pas arrivé (`access.loaded`), une vue gardée n'affiche ni l'un ni l'autre : un
 * lien `?focus=gsea` ouvert à froid par quelqu'un qui a le module ne doit pas montrer un cadenas.
 *
 * Elle exige un `ComparisonSelectionProvider` au-dessus : seuils, sélection et voie regardée y
 * vivent.
 */
export default function FocusDialog({ kind, context, access, onClose }: FocusDialogProps) {
  if (kind === null) return null;

  const view = FOCUS_VIEWS[kind];
  const { lock } = view;

  let body: ReactNode;
  if (!lock || access[lock.flag]) {
    body = view.render(context);
  } else if (!access.loaded) {
    body = (
      <div role="status" className="p-8 text-center text-body-sm text-muted">
        Loading…
      </div>
    );
  } else {
    const copy = LOCKED_COPY[lock.copy];
    body = <LockedPart module={lock.module} title={copy.title} body={copy.body} />;
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="full"
      title={`${FOCUS_TITLES[kind]}, ${context.actualComparisonName}`}
    >
      {body}
    </Dialog>
  );
}
