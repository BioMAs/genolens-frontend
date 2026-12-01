'use client';

/**
 * L'étude : une page, à la place des onglets du projet, de son menu ⋯ et de la page d'analyse.
 *
 * De haut en bas :
 *   - l'en-tête : le nom de l'étude, sa description, les seuils auxquels tout est compté (en
 *     lecture seule, comme le Venn : ils se règlent dans la lecture d'une comparaison) et
 *     `New analysis`, vers la nouvelle analyse (`/new`, l'étude pré-choisie), à qui peut gérer
 *     les données ;
 *   - une ligne courte pour les analyses pas encore prêtes (en file, en cours, en échec) ;
 *   - la table des comparaisons — toutes, le résumé de l'étude les donne d'un coup — où cocher
 *     deux lignes mène à Comparer ;
 *   - quatre volets repliés : échantillons et plan, méthode et qualité, gènes enregistrés,
 *     personnes et activité.
 *
 * Quand une analyse finit, ses comparaisons et ses jeux n'existent que côté serveur : la page
 * redemande le résumé et les jeux, comme la page d'analyse le faisait à la même transition.
 */

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { useAnalyses } from '@/hooks/useAnalyses';
import { useAutoTour } from '@/hooks/useAutoTour';
import { useProjectSummary } from '@/hooks/useProjectData';
import { useProjectPermissions } from '@/hooks/useProjectPermissions';
import { useStudyThresholds } from '@/hooks/useStudyThresholds';
import { SelfServiceAnalysisStatus, type SelfServiceAnalysis } from '@/types';
import { studyThresholdsText } from '@/utils/volcano';
import StudyComparisonsTable from './StudyComparisonsTable';
import StudyPanels from './StudyPanels';
import StudyStatusLine from './StudyStatusLine';
import { compareHref } from './studyRoutes';
import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';

const EMPTY_ANALYSES: SelfServiceAnalysis[] = [];

const isActive = (status: SelfServiceAnalysisStatus) =>
  status === SelfServiceAnalysisStatus.PENDING || status === SelfServiceAnalysisStatus.RUNNING;

/**
 * Redemande ce qu'une analyse qui finit vient de créer : le résumé (les comparaisons), les jeux,
 * et la liste paginée des comparaisons. Les clés sont celles qu'`AnalysisResultsHub` invalidait.
 */
function useRefreshWhenAnalysesFinish(projectId: string, analyses: readonly SelfServiceAnalysis[]) {
  const queryClient = useQueryClient();
  const active = useRef<Set<string>>(new Set());
  useEffect(() => {
    const before = active.current;
    const finished = analyses.some(
      (a) => before.has(a.id) && a.status === SelfServiceAnalysisStatus.DONE
    );
    active.current = new Set(analyses.filter((a) => isActive(a.status)).map((a) => a.id));
    if (!finished) return;
    void queryClient.invalidateQueries({ queryKey: ['datasets', 'project', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['project', projectId, 'summary'] });
    void queryClient.invalidateQueries({ queryKey: ['project', projectId, 'comparisons'] });
  }, [analyses, projectId, queryClient]);
}

export default function StudyPage({ projectId }: { projectId: string }) {
  // L'ancre du guide reste sur la page : son étape « Project overview » la vise toujours.
  useAutoTour('project-overview');
  const router = useRouter();
  const { data: summary, isLoading, isError } = useProjectSummary(projectId);
  const { data: analysesData } = useAnalyses(projectId);
  const analyses = analysesData?.items ?? EMPTY_ANALYSES;
  const [thresholds] = useStudyThresholds(projectId);
  const { canManageData } = useProjectPermissions(projectId);
  useRefreshWhenAnalysesFinish(projectId, analyses);

  if (isLoading) {
    return <div className="p-8 text-center text-body-sm text-muted">Loading…</div>;
  }
  if (isError || !summary?.project) {
    return (
      <div className="p-8 text-center text-body-sm text-muted">
        {isError ? 'Failed to load the study.' : 'Project not found.'}
      </div>
    );
  }

  const { project, comparisons } = summary;
  const newAnalysis = (
    <Link href={newAnalysisHref(projectId)} className={buttonClasses({ size: 'sm' })}>
      <Plus className="h-3.5 w-3.5" aria-hidden /> New analysis
    </Link>
  );

  return (
    <div className="page-container" data-tour="project-overview">
      <PageHeader
        title={project.name}
        titleVariant="name"
        crumbs={[{ label: 'Home', href: '/dashboard' }, { label: project.name }]}
        description={project.description || undefined}
        meta={
          <span className="text-body-sm text-secondary">
            {/* At their default, the table counts each comparison at its analysis's thresholds. */}
            {`Thresholds: ${studyThresholdsText(thresholds)}`}
          </span>
        }
        actions={canManageData ? [{ node: newAnalysis }] : []}
      />

      <div className="mt-8 space-y-12 pb-16">
        <section aria-labelledby="study-comparisons" className="space-y-3">
          <h2 id="study-comparisons" className="text-title font-semibold text-primary">
            Comparisons
          </h2>
          <StudyStatusLine projectId={projectId} analyses={analyses} />
          {comparisons.length === 0 ? (
            <div className="rounded-card border border-dashed border-line px-6 py-10 text-center">
              <p className="text-body-sm text-secondary">
                No comparison yet. An analysis compares groups of samples and lists its comparisons here.
              </p>
              {canManageData && <div className="mt-4 flex justify-center">{newAnalysis}</div>}
            </div>
          ) : (
            <StudyComparisonsTable
              projectId={projectId}
              comparisons={comparisons}
              thresholds={thresholds}
              onCompare={(picks) => router.push(compareHref(projectId, picks))}
            />
          )}
        </section>

        <StudyPanels projectId={projectId} />
      </div>
    </div>
  );
}
