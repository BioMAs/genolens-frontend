'use client';

/**
 * Les analyses de l'étude qui ne sont pas prêtes : en file, en cours, en échec. Une ligne courte,
 * au-dessus de la table des comparaisons.
 *
 * Sans elle, une analyse qui tourne serait invisible jusqu'à la fin : ses comparaisons n'existent
 * pas encore. Aucun lien : la page d'analyse redirige vers l'étude. Ce que la carte d'analyse de
 * l'onglet Analyses offrait et qui reste utile ici tient dans la ligne : l'étape en cours,
 * l'annulation d'une analyse active, et pour une analyse en échec son message et sa suppression
 * (« Delete analysis », à qui le serveur l'accorde). Une analyse active n'a que « Cancel », comme
 * sur la carte : la supprimer en cours toucherait au quota du mois.
 * Une analyse annulée n'y est pas : on l'a arrêtée, elle n'attend rien.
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
];

const LABEL: Partial<Record<SelfServiceAnalysisStatus, string>> = {
  [SelfServiceAnalysisStatus.RUNNING]: 'Running',
  [SelfServiceAnalysisStatus.PENDING]: 'Queued',
  [SelfServiceAnalysisStatus.FAILED]: 'Failed',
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
        const active = analysis.status !== SelfServiceAnalysisStatus.FAILED;
        const step = active ? analysisStepLabel(analysis.current_step) : '';
        return (
          <li key={analysis.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Dot variant={active ? 'processing' : 'failed'} size={7} />
            <span className="font-medium text-primary">{analysis.name}</span>
            <span className={active ? 'text-secondary' : 'text-danger'}>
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
            {!active && analysis.error_message && (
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
