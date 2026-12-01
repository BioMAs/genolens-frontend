'use client';

/**
 * La nouvelle analyse sur une page, à la place de l'assistant en six écrans (type de données,
 * fichiers, validation, réglages, lancement, résultats).
 *
 * Une liste de trois blocs, visibles d'un coup, dans l'ordre où l'on remplit :
 *   1. `Your counts` — l'étude (existante, pré-choisie par `?project=`, ou le nom d'une nouvelle)
 *      et la table de comptes, envoyée ou importée de NCBI GEO ;
 *   2. `Samples and groups` — la feuille d'échantillons et sa vérification contre les comptes ;
 *      actif une fois la table de comptes reçue ;
 *   3. `Comparisons` — proposées par `ContrastBuilder` à partir des groupes de la feuille (ou un
 *      fichier de contrastes), le nom de l'analyse, l'espèce (en vue, pré-remplie par une série
 *      GEO) et les autres réglages de méthode, repliés ; actif une fois la feuille reçue.
 * Puis `Start the analysis`, jamais grisé faute d'un fichier : il dit ce qui manque, à côté du
 * champ concerné, et y porte le focus. Sinon il envoie la requête de l'assistant
 * (`buildLaunchRequest`, paramètres de `buildLaunchParams`) et ouvre l'étude, dont la ligne d'état
 * montre le calcul.
 *
 * Transcriptomique seule : l'étape de type de données n'offrait qu'elle. Les réglages de
 * classification hiérarchique ne servaient qu'au lien de l'écran « Résultats » : ils se règlent sur
 * la page de classification. Les cartes d'envoi, la bascule GEO, les comparaisons, la vérification
 * et les champs de méthode sont ceux de l'assistant, sortis dans ce dossier avec les mêmes requêtes.
 *
 * Une nouvelle étude n'est créée qu'au premier fichier choisi ou à la première importation GEO,
 * jamais à l'ouverture (`useStudyChoice`).
 *
 * Les comparaisons ont trois modes : construites, un fichier, ou « Several factors » (un plan
 * multi-facteurs, module scientifique). La requête ne porte que les données du mode actif : le
 * plan n'est lu que dans ce mode, et le fichier de contrastes ne l'est pas dans celui-là, quoi
 * que la page garde encore d'un mode quitté.
 */

import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Loader, Play } from 'lucide-react';
import AnalysisQuotaNotice, {
  useAnalysisQuotaBlocked,
} from '@/components/analyses/AnalysisQuotaNotice';
import QCDashboard from '@/components/QCDashboard';
import { buttonClasses } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import GeoImportPanel from '@/components/new-analysis/GeoImportPanel';
import { buildLaunchParams, buildLaunchRequest } from '@/components/new-analysis/launchParams';
import {
  DEFAULT_DESEQ2_PARAMS,
  DEFAULT_ENRICHMENT,
  type EnrichmentConfig,
} from './methodDefaults';
import { useAnnoDbCategories, useCreateAnalysis } from '@/hooks/useAnalyses';
import { useProjectDatasets } from '@/hooks/useProjectData';
import { useProject, useProjects } from '@/hooks/useProjects';
import { cn } from '@/lib/cn';
import { useModuleAccess } from '@/hooks/useModuleAccess';
import { AnalysisParams, Dataset, DatasetStatus, DesignSpec } from '@/types';
import ComparisonsInput, { type ComparisonsMode } from './ComparisonsInput';
import { DataCheckSummary, useDataCheck } from './DataCheck';
import DatasetUploadCard from './DatasetUploadCard';
import FileFormatReference from './FileFormatReference';
import {
  DEA_METHOD_OPTIONS,
  Deseq2Fields,
  EnrichmentFields,
  SPECIES_OPTIONS,
  speciesFromOrganism,
} from './MethodFields';
import SourceToggle, { type SourceMode } from './SourceToggle';
import StudyPicker from './StudyPicker';
import { UPLOAD_SLOTS } from './uploadSlots';
import { refusalText } from './refusalText';
import { useStudyChoice } from './useStudyChoice';

type Field = 'counts' | 'samples' | 'comparisons' | 'name';

interface Problem {
  field: Field;
  message: string;
}

/** Les études proposées : les cent dernières, comme le tableau de bord (même cache). */
const STUDY_LIST = { page_size: 100, sort_by: 'updated_at', sort_order: 'desc' } as const;

/** Un fichier envoyé qui n'est pas prêt : ce que dit le bouton. */
function fileProblem(
  dataset: Dataset | undefined,
  field: Field,
  failed: string,
  reading: string
): Problem | null {
  if (dataset?.status === DatasetStatus.FAILED) return { field, message: failed };
  if (dataset?.status !== DatasetStatus.READY) return { field, message: reading };
  return null;
}

/** Porte le focus sur le premier contrôle de la zone, ou sur la zone elle-même. */
function focusFirstControl(area: HTMLElement | null) {
  if (!area) return;
  const control = area.querySelector<HTMLElement>(
    'button:not([disabled]), input:not([disabled]):not([type="file"]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])'
  );
  (control ?? area).focus();
}

export default function NewAnalysisPage({ projectId }: { projectId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const study = useStudyChoice(projectId);
  const studyId = study.choice.kind === 'existing' ? study.choice.id : '';

  const { data: studiesData } = useProjects(STUDY_LIST);
  const { data: selectedStudy } = useProject(studyId);
  const { data: datasets = [] } = useProjectDatasets(studyId);

  const [sourceMode, setSourceMode] = useState<SourceMode>('upload');
  const [matrixId, setMatrixId] = useState<string | null>(null);
  const [samplesId, setSamplesId] = useState<string | null>(null);
  const [contrastsId, setContrastsId] = useState<string | null>(null);
  const [conditionColumn, setConditionColumn] = useState<string | null>(null);
  const [comparisonsMode, setComparisonsMode] = useState<ComparisonsMode>('builder');
  /** The design the builder last reported as launchable; only read in the Several factors mode. */
  const [designSpec, setDesignSpec] = useState<DesignSpec | null>(null);
  /** The design builder is waiting for the server: no design yet, but one may be on its way. */
  const [designChecking, setDesignChecking] = useState(false);
  const [analysisName, setAnalysisName] = useState('');
  const [species, setSpecies] = useState('human');
  const [deseq2Params, setDeseq2Params] = useState<AnalysisParams>({ ...DEFAULT_DESEQ2_PARAMS });
  const [enrichment, setEnrichment] = useState<EnrichmentConfig>({ ...DEFAULT_ENRICHMENT });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qcOpen, setQcOpen] = useState(false);
  /** Le champ que `Start the analysis` a désigné ; son message tient tant que le manque reste. */
  const [asked, setAsked] = useState<Field | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launched, setLaunched] = useState(false);

  const countsRef = useRef<HTMLDivElement>(null);
  const samplesRef = useRef<HTMLDivElement>(null);
  const comparisonsRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const speciesId = useId();

  const createAnalysis = useCreateAnalysis();
  const quotaBlocked = useAnalysisQuotaBlocked();
  const anno = useAnnoDbCategories(species || 'human', settingsOpen);
  const moduleAccess = useModuleAccess();
  const canUseDesign = moduleAccess.science;
  // Until the profile is in, `science` is false for everyone: that is "not known", not "locked".
  const designAccessLoaded = moduleAccess.loaded;
  const designMode = comparisonsMode === 'design';
  // The request carries one mode's data. Whatever the page still holds from another mode is not
  // read: the design only in its own mode (and with the module), the contrasts only outside it.
  const activeDesign = designMode && canUseDesign ? designSpec : null;
  const activeContrastsId = designMode ? null : contrastsId;
  const check = useDataCheck({
    datasets,
    matrixDatasetId: matrixId,
    samplesDatasetId: samplesId,
    conditionColumn: designMode ? null : conditionColumn,
    designMode,
  });
  const { matrixDs, samplesDs } = check;
  const contrastsDs = contrastsId ? datasets.find((d) => d.id === contrastsId) : undefined;

  const countsIn = matrixId !== null;
  const samplesIn = samplesId !== null;
  const filesSent = countsIn || samplesIn || contrastsId !== null;

  // ── Les fichiers reçus ─────────────────────────────────────────────────────
  // La liste des jeux est redemandée pour l'étude qui a reçu le fichier : au premier envoi, elle
  // vient d'être créée, et le rendu qui a lancé l'envoi ne la connaissait pas encore. Une lecture
  // encore en vol (partie avant la fin de l'envoi) est annulée d'abord : une relance s'y
  // raccrocherait, et la liste resterait sans le fichier.
  const refreshDatasets = (receivingStudy: string) => {
    const queryKey = ['datasets', 'project', receivingStudy];
    void queryClient
      .cancelQueries({ queryKey })
      .then(() => queryClient.invalidateQueries({ queryKey }));
  };

  const handleCountsUploaded = (datasetId: string, receivingStudy: string) => {
    setMatrixId(datasetId);
    refreshDatasets(receivingStudy);
  };
  const handleSamplesUploaded = (datasetId: string, receivingStudy: string) => {
    setSamplesId(datasetId);
    refreshDatasets(receivingStudy);
  };
  const handleContrastsUploaded = (datasetId: string, receivingStudy: string) => {
    setContrastsId(datasetId);
    // Un fichier envoyé ne dit pas sur quelle colonne il porte : le pipeline retombe sur ses alias.
    setConditionColumn(null);
    refreshDatasets(receivingStudy);
  };
  const handleContrastsBuilt = (datasetId: string, column: string) => {
    setContrastsId(datasetId);
    setConditionColumn(column);
    refreshDatasets(studyId);
  };
  // Another way of setting the comparisons. Build and Upload a file make the same thing (a
  // contrast file): going from one to the other starts that file over. "Several factors" is a side
  // trip: entering it, even locked, or coming back from it leaves the single-factor work as it was
  // (the request ignores it meanwhile: `activeContrastsId`), and what the design builder had
  // reported goes.
  const handleComparisonsMode = (next: ComparisonsMode) => {
    const sideTrip = next === 'design' || comparisonsMode === 'design';
    setComparisonsMode(next);
    setDesignSpec(null);
    setDesignChecking(false);
    if (sideTrip) return;
    setContrastsId(null);
    setConditionColumn(null);
  };
  // `useImportFromGeo` redemande déjà les jeux de l'étude importée. L'organisme de la série
  // pré-remplit l'espèce quand il correspond à une espèce proposée ; sinon elle ne change pas.
  const handleGeoImported = (ids: {
    matrixDatasetId: string;
    samplesDatasetId: string;
    organism: string;
  }) => {
    setMatrixId(ids.matrixDatasetId);
    setSamplesId(ids.samplesDatasetId);
    const reported = speciesFromOrganism(ids.organism);
    if (reported) setSpecies(reported);
    setSourceMode('upload');
  };

  // ── Ce qui manque encore, dans l'ordre de la page ──────────────────────────
  /** Pourquoi il n'y a pas de plan à lancer : le module, ou le plan lui-même, ou sa vérification. */
  const designProblem = (): string => {
    if (!canUseDesign) {
      return designAccessLoaded
        ? 'Multi-factor designs need the scientific module'
        : 'Your access to multi-factor designs is still being checked';
    }
    return designChecking
      ? 'The design is being checked…'
      : 'Set up a valid design with at least one contrast first';
  };
  const missing = (): Problem | null => {
    if (!matrixId) return { field: 'counts', message: 'Add a count table first' };
    const counts = fileProblem(
      matrixDs,
      'counts',
      'The count table could not be read. Try a different file.',
      'The count table is still being read.'
    );
    if (counts) return counts;
    if (!samplesId) return { field: 'samples', message: 'Add a sample sheet' };
    const samples = fileProblem(
      samplesDs,
      'samples',
      'The sample sheet could not be read. Try a different file.',
      'The sample sheet is still being read.'
    );
    if (samples) return samples;
    if (check.report.blocking) return { field: 'samples', message: 'Fix the sample sheet first' };
    if (designMode) {
      if (!activeDesign) return { field: 'comparisons', message: designProblem() };
    } else {
      if (!contrastsId) return { field: 'comparisons', message: 'Choose the comparisons first' };
      const comparisons = fileProblem(
        contrastsDs,
        'comparisons',
        'The comparisons could not be read. Try again.',
        'The comparisons are still being read.'
      );
      if (comparisons) return comparisons;
    }
    if (!analysisName.trim()) return { field: 'name', message: 'Name the analysis' };
    return null;
  };
  const current = missing();
  const shown = asked !== null && current?.field === asked ? current : null;

  const focusField = (field: Field) => {
    if (field === 'name') {
      nameRef.current?.focus();
      return;
    }
    const areas: Record<Exclude<Field, 'name'>, RefObject<HTMLDivElement | null>> = {
      counts: countsRef,
      samples: samplesRef,
      comparisons: comparisonsRef,
    };
    focusFirstControl(areas[field].current);
  };

  const start = async () => {
    setLaunchError(null);
    if (current || !matrixId || !samplesId || (!activeDesign && !activeContrastsId)) {
      const field = current?.field ?? 'counts';
      setAsked(field);
      focusField(field);
      return;
    }
    setAsked(null);
    try {
      await createAnalysis.mutateAsync(
        buildLaunchRequest({
          projectId: studyId,
          analysisName,
          dataType: 'transcriptomics',
          matrixDatasetId: matrixId,
          samplesDatasetId: samplesId,
          contrastsDatasetId: activeContrastsId,
          designSpec: activeDesign,
          conditionColumn: designMode ? null : conditionColumn,
          // The formula select is hidden with a design of one's own: a value left by the
          // single-factor modes is not sent unseen.
          params: buildLaunchParams(
            designMode ? { ...deseq2Params, design: DEFAULT_DESEQ2_PARAMS.design } : deseq2Params,
            enrichment,
            species
          ),
        })
      );
      setLaunched(true);
      router.push(`/projects/${encodeURIComponent(studyId)}`);
    } catch (err: unknown) {
      // Un refus peut porter un objet (licence) ou une liste (422) : toujours du texte ici.
      setLaunchError(refusalText(err, 'Failed to launch analysis. Please try again.'));
    }
  };

  // ── En-tête ────────────────────────────────────────────────────────────────
  const studyName = studyId
    ? (selectedStudy?.name ?? studiesData?.items.find((s) => s.id === studyId)?.name)
    : undefined;
  const crumbs =
    studyId && studyName
      ? [
          { label: 'Home', href: '/dashboard' },
          { label: studyName, href: `/projects/${encodeURIComponent(studyId)}` },
          { label: 'New analysis' },
        ]
      : [{ label: 'New analysis' }];

  const methodSummary = [
    DEA_METHOD_OPTIONS.find((o) => o.value === (deseq2Params.de_method ?? 'all'))?.label.replace(
      / \(recommended\)$/,
      ''
    ),
    `FDR ${deseq2Params.fdr}`,
    `fold-change ${(2 ** deseq2Params.min_log2fc).toFixed(2)}×`,
  ].join(' · ');

  const starting = createAnalysis.isPending || launched;

  return (
    <div className="page-container" data-measure="prose">
      <PageHeader
        title="New analysis"
        description="RNA-seq counts, the samples and their groups, the comparisons to make. GenoLens runs the differential expression and the enrichment, then the study shows the results."
        crumbs={crumbs}
      />

      <ol aria-label="New analysis" className="mt-8 space-y-6">
        <Block
          index={1}
          title="Your counts"
          hint="The study this analysis belongs to, and the count table: raw counts, one column per sample."
          active
        >
          <StudyPicker
            choice={study.choice}
            onChange={study.setChoice}
            studies={studiesData?.items ?? []}
            selected={selectedStudy}
            problem={study.problem}
            locked={study.bound || filesSent || study.creating}
            nameInputRef={study.nameInputRef}
          />
          <SourceToggle mode={sourceMode} onChange={setSourceMode} />
          <div ref={countsRef} tabIndex={-1} className="space-y-2 outline-none">
            {sourceMode === 'geo' ? (
              <GeoImportPanel
                projectId={studyId}
                resolveProjectId={study.ensureStudy}
                onImported={handleGeoImported}
              />
            ) : (
              <DatasetUploadCard
                config={UPLOAD_SLOTS.matrix}
                projectId={studyId}
                resolveProjectId={study.ensureStudy}
                dataset={matrixDs}
                isActive
                onUploaded={handleCountsUploaded}
              />
            )}
            {shown?.field === 'counts' && <FieldProblem>{shown.message}</FieldProblem>}
          </div>
          {check.isMatrixReady && matrixDs && (
            <details
              className="rounded-control border border-line px-4 py-3 text-body-sm"
              onToggle={(e) => setQcOpen(e.currentTarget.open)}
            >
              <summary className="cursor-pointer select-none font-medium text-secondary">
                Library sizes and sample statistics
              </summary>
              {qcOpen && (
                <div className="mt-4">
                  <QCDashboard datasets={samplesDs ? [matrixDs, samplesDs] : [matrixDs]} />
                </div>
              )}
            </details>
          )}
          <FileFormatReference />
        </Block>

        <Block
          index={2}
          title="Samples and groups"
          hint={
            countsIn
              ? 'The sample sheet: which column of the count table is which sample, and its group.'
              : 'Opens once the count table is in.'
          }
          active={countsIn}
        >
          <div ref={samplesRef} tabIndex={-1} className="space-y-3 outline-none">
            <DatasetUploadCard
              config={UPLOAD_SLOTS.samples}
              projectId={studyId}
              resolveProjectId={study.ensureStudy}
              dataset={samplesDs}
              isActive={countsIn}
              onUploaded={handleSamplesUploaded}
            />
            {shown?.field === 'samples' && <FieldProblem>{shown.message}</FieldProblem>}
            {countsIn && samplesIn && <DataCheckSummary check={check} />}
          </div>
        </Block>

        <Block
          index={3}
          title="Comparisons"
          hint={
            samplesIn
              ? 'Pick the groups to compare: GenoLens proposes them from your sample sheet.'
              : 'Opens once the sample sheet is in.'
          }
          active={samplesIn}
        >
          <div className="space-y-2">
            <ComparisonsInput
              projectId={studyId}
              // The design builder reads the counts' samples: it waits for the counts to be ready.
              matrixDatasetId={check.isMatrixReady ? matrixId : null}
              samplesDatasetId={samplesId}
              samplesReady={check.isSamplesReady}
              contrastsDatasetId={contrastsId}
              contrastsDataset={contrastsDs}
              canUseDesign={canUseDesign}
              designAccessLoaded={designAccessLoaded}
              onUploaded={handleContrastsUploaded}
              onBuilt={handleContrastsBuilt}
              onDesign={setDesignSpec}
              onDesignChecking={setDesignChecking}
              onModeChange={handleComparisonsMode}
              resolveProjectId={study.ensureStudy}
              bodyRef={comparisonsRef}
            />
            {shown?.field === 'comparisons' && <FieldProblem>{shown.message}</FieldProblem>}
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <label htmlFor={nameId} className="mb-1 block text-body-sm font-medium text-primary">
                Analysis name
              </label>
              <Input
                id={nameId}
                ref={nameRef}
                value={analysisName}
                onChange={(e) => setAnalysisName(e.target.value)}
                placeholder="e.g. Treatment A vs Control — Batch 1"
              />
              {shown?.field === 'name' && <FieldProblem>{shown.message}</FieldProblem>}
            </div>
            {/* L'espèce reste en vue : elle décide de la base d'enrichissement, et une série GEO
                la pré-remplit. Les autres réglages restent repliés. */}
            <div>
              <label htmlFor={speciesId} className="mb-1 block text-body-sm font-medium text-primary">
                Species
              </label>
              <select
                id={speciesId}
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
                className="block h-9 w-full rounded-control border border-line bg-surface px-3 text-body-sm text-primary focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed"
              >
                {SPECIES_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <details
            className="rounded-card border border-line"
            onToggle={(e) => setSettingsOpen(e.currentTarget.open)}
          >
            <summary className="cursor-pointer select-none px-4 py-3 text-body-sm">
              <span className="font-semibold text-primary">Method settings</span>
              <span className="ml-2 text-caption text-muted">{methodSummary}</span>
            </summary>
            <div className="border-t border-line">
              <h3 className="px-4 pt-4 text-caption font-semibold text-secondary">
                Differential expression
              </h3>
              <Deseq2Fields params={deseq2Params} onChange={setDeseq2Params} hideDesign={designMode} />
              <h3 className="border-t border-line px-4 pt-4 text-caption font-semibold text-secondary">
                Enrichment
              </h3>
              <EnrichmentFields
                species={species}
                enrichment={enrichment}
                categories={anno.data?.categories ?? []}
                loading={anno.isLoading}
                onChangeSpecies={setSpecies}
                onChangeEnrichment={setEnrichment}
                showSpecies={false}
              />
            </div>
          </details>
        </Block>
      </ol>

      <div className="mt-8 space-y-4 pb-16">
        <AnalysisQuotaNotice />
        {launchError && (
          <div
            role="alert"
            className="rounded-control border border-danger/30 bg-danger-soft px-4 py-3 text-body-sm text-danger-ink"
          >
            <p className="font-semibold">Launch failed</p>
            <p className="mt-1 text-caption">{launchError}</p>
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={start}
            disabled={starting || quotaBlocked}
            title={quotaBlocked ? 'No analysis left this month. Upgrade to continue.' : undefined}
            className={buttonClasses({ size: 'lg' })}
          >
            {starting ? (
              <>
                <Loader className="h-4 w-4 animate-spin" aria-hidden /> Starting…
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden /> Start the analysis
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Un bloc de la page : son numéro, son titre (qui nomme le `<fieldset>`), une ligne d'aide, et
 * ses champs. Inactif, le `<fieldset>` est désactivé — ses contrôles avec lui — et s'estompe.
 */
function Block({
  index,
  title,
  hint,
  active,
  children,
}: {
  index: number;
  title: string;
  hint: string;
  active: boolean;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <li className="rounded-card border border-line bg-surface">
      <fieldset
        aria-labelledby={headingId}
        disabled={!active}
        className={cn('min-w-0 space-y-4 p-6', !active && 'opacity-60')}
      >
        <div className="flex items-baseline gap-3">
          <span
            aria-hidden
            className={cn(
              'font-mono text-caption font-semibold',
              active ? 'text-plum' : 'text-muted'
            )}
          >
            {index}
          </span>
          <div>
            <h2 id={headingId} className="text-title font-semibold text-primary">
              {title}
            </h2>
            <p className="mt-1 text-body-sm text-secondary">{hint}</p>
          </div>
        </div>
        {children}
      </fieldset>
    </li>
  );
}

/** Ce qui manque à ce champ, dit par `Start the analysis`. */
function FieldProblem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-body-sm font-medium text-danger-ink">
      {children}
    </p>
  );
}
