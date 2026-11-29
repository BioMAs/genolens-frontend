'use client';

/**
 * Les analyses de l'étude qui ne sont pas prêtes : en file, en cours, en échec, annulées. Une ligne
 * courte, au-dessus de la table des comparaisons.
 *
 * Sans elle, une analyse qui tourne serait invisible jusqu'à la fin : ses comparaisons n'existent
 * pas encore. Aucun lien : la page d'analyse redirige vers l'étude. Ce que la carte d'analyse de
 * l'onglet Analyses offrait et qui reste utile ici tient dans la ligne : l'étape en cours,
 * l'annulation d'une analyse active, le message d'une analyse en échec, et la suppression d'une
 * analyse terminée sans résultat — en échec ou annulée (« Delete analysis », à qui le serveur
 * l'accorde). Une analyse active n'a que « Cancel », comme sur la carte : la supprimer en cours
 * toucherait au quota du mois. Une analyse annulée reste listée, sans quoi elle disparaîtrait et
 * ne pourrait plus être supprimée : « Cancel », puis « Delete analysis ».
 */

import { Dot } from '@/components/ui/dot';
import CancelAnalysisButton from '@/components/analyses/CancelAnalysisButton';
import DeleteAnalysisButton from './DeleteAnalysisButton';
import { analysisStepLabel } from '@/utils/analysisSteps';
import { SelfServiceAnalysisStatus, type SelfServiceAnalysis } from '@/types';

/** Les états qui attendent quelque chose ; l'ordre est celui de la ligne. */
const NOT_READY: ReadonlyArray<SelfServiceAnalysisStatus> = [
  SelfServiceAnalysisStatus.RUNNING,
  SelfServiceAnalysisStatus.PENDING,
  SelfServiceAnalysisStatus.FAILED,
  SelfServiceAnalysisStatus.CANCELLED,
];

const LABEL: Partial<Record<SelfServiceAnalysisStatus, string>> = {
  [SelfServiceAnalysisStatus.RUNNING]: 'Running',
  [SelfServiceAnalysisStatus.PENDING]: 'Queued',
  [SelfServiceAnalysisStatus.FAILED]: 'Failed',
  [SelfServiceAnalysisStatus.CANCELLED]: 'Cancelled',
};

export function analysesNotReady(analyses: readonly SelfServiceAnalysis[]): SelfServiceAnalysis[] {
  return NOT_READY.flatMap((status) => analyses.filter((a) => a.status === status));
}

export default function StudyStatusLine({
  projectId,
  analyses,
}: {
  projectId: string;
  analyses: readonly SelfServiceAnalysis[];
}) {
  const waiting = analysesNotReady(analyses);
  if (waiting.length === 0) return null;

  return (
    <ul
      aria-label="Analyses not ready"
      className="flex flex-col gap-2 rounded-card border border-line bg-surface px-4 py-3 text-body-sm"
    >
      {waiting.map((analysis) => {
        const active =
          analysis.status === SelfServiceAnalysisStatus.RUNNING ||
          analysis.status === SelfServiceAnalysisStatus.PENDING;
        const failed = analysis.status === SelfServiceAnalysisStatus.FAILED;
        const step = active ? analysisStepLabel(analysis.current_step) : '';
        return (
          <li key={analysis.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Dot variant={active ? 'processing' : failed ? 'failed' : 'default'} size={7} />
            <span className="font-medium text-primary">{analysis.name}</span>
            <span className={failed ? 'text-danger' : 'text-secondary'}>
              {LABEL[analysis.status]}
              {step && <span className="text-muted">{` · ${step}`}</span>}
            </span>
            {active && (
              <CancelAnalysisButton
                analysisId={analysis.id}
                analysisName={analysis.name}
                className="text-caption text-muted hover:text-danger-ink-hover"
              />
            )}
            {!active && <DeleteAnalysisButton analysis={analysis} projectId={projectId} />}
            {failed && analysis.error_message && (
              <details className="basis-full">
                <summary className="cursor-pointer text-caption text-muted">View error</summary>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-control bg-danger-soft p-2 text-caption text-danger-ink">
                  {analysis.error_message}
                </pre>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
