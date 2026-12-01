'use client';

/**
 * La vérification des fichiers : la feuille d'échantillons contre la table de comptes (identifiants
 * d'échantillons, colonne de condition, réplicats, profondeur de lecture).
 *
 * Sortie de `StepDataValidation` sans rien changer à ses règles (`buildValidationReport`) : le
 * calcul (`useDataCheck`) et le résumé (`DataCheckSummary` — ce qui bloque, les avertissements, les
 * contrôles impossibles, « tout est bon »). L'assistant garde autour son en-tête, ses lignes d'état
 * et ses graphiques de qualité ; la nouvelle analyse place le résumé sous la feuille d'échantillons.
 */

import { useMemo } from 'react';
import { AlertTriangle, CheckCircle, Info, XCircle } from 'lucide-react';
import { useDatasetQuery } from '@/hooks/useDatasets';
import { cn } from '@/lib/cn';
import { buildValidationReport, type ValidationIssue, type ValidationReport } from '@/lib/dataValidation';
import { Dataset, DatasetStatus } from '@/types';

export interface DataCheck {
  matrixDs: Dataset | undefined;
  samplesDs: Dataset | undefined;
  isMatrixReady: boolean;
  isSamplesReady: boolean;
  report: ValidationReport;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  allPassed: boolean;
  metricsUnavailable: boolean;
  sampleSheetError: boolean;
}

export function useDataCheck({
  datasets,
  matrixDatasetId,
  samplesDatasetId,
  conditionColumn = null,
  designMode = false,
}: {
  /** Les jeux de l'étude (`useProjectDatasets`). */
  datasets: Dataset[];
  matrixDatasetId: string | null;
  samplesDatasetId: string | null;
  /** Grouping column picked in the contrast builder; null for an uploaded contrast file. */
  conditionColumn?: string | null;
  /** Several factors mode: no condition column is expected in the sample sheet. */
  designMode?: boolean;
}): DataCheck {
  const matrixDs = matrixDatasetId ? datasets.find(d => d.id === matrixDatasetId) : undefined;
  const samplesDs = samplesDatasetId ? datasets.find(d => d.id === samplesDatasetId) : undefined;

  const isMatrixReady = matrixDs?.status === DatasetStatus.READY;
  const isSamplesReady = samplesDs?.status === DatasetStatus.READY;

  // Same query (and cache entry) as the ContrastBuilder.
  const { data: sampleSheet, isError: sampleSheetError } =
    useDatasetQuery(samplesDatasetId ?? '', 10000, isSamplesReady);

  const report = useMemo(
    () => buildValidationReport({
      matrixMetadata: matrixDs?.dataset_metadata,
      sampleRows: sampleSheet?.data,
      sampleColumns: sampleSheet?.columns,
      conditionColumn,
      designMode,
    }),
    [matrixDs?.dataset_metadata, sampleSheet, conditionColumn, designMode],
  );

  const bothReady = isMatrixReady && isSamplesReady;
  return {
    matrixDs,
    samplesDs,
    isMatrixReady,
    isSamplesReady,
    report,
    warnings: report.issues.filter(i => !i.blocking),
    errors: report.issues.filter(i => i.blocking),
    allPassed: bothReady && report.complete && report.issues.length === 0,
    metricsUnavailable: bothReady && (sampleSheetError || report.matrixMetricsMissing),
    sampleSheetError,
  };
}

/** Ce qui bloque, les avertissements, les contrôles impossibles, et « tout est bon ». */
export function DataCheckSummary({ check }: { check: DataCheck }) {
  const { errors, warnings, metricsUnavailable, sampleSheetError, allPassed } = check;
  return (
    <>
      {/* Blocking problems */}
      {errors.length > 0 && (
        <div role="alert" className="rounded-control border border-danger/30 bg-danger-soft p-4 space-y-3">
          <div className="flex items-center gap-2">
            <XCircle className="h-4 w-4 text-danger-ink" />
            <p className="text-body-sm font-semibold text-danger-ink">Fix this before continuing</p>
          </div>
          <IssueList issues={errors} tone="text-danger-ink" />
        </div>
      )}

      {/* Warnings */}
      {warnings.length > 0 && (
        <div className="rounded-control border border-warning/30 bg-warning-soft p-4 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning-ink" />
            <p className="text-body-sm font-semibold text-warning-ink">
              {warnings.length === 1 ? '1 warning' : `${warnings.length} warnings`}
            </p>
          </div>
          <IssueList issues={warnings} tone="text-warning-ink" />
          <p className="text-caption text-warning-ink pl-6">
            You can continue, but review these before interpreting results.
          </p>
        </div>
      )}

      {metricsUnavailable && (
        <div className="flex items-start gap-2 rounded-control border border-info/30 bg-info-soft px-4 py-3">
          <Info className="mt-1 h-4 w-4 shrink-0 text-info-ink" />
          <p className="text-body-sm text-info-ink">
            {sampleSheetError
              ? 'The sample sheet could not be read, so it was not checked against the count matrix.'
              : 'Some checks could not run: per-sample read and gene counts are missing for this ' +
                'count matrix (it was probably uploaded before these checks existed). Upload it ' +
                'again to run them.'}
          </p>
        </div>
      )}

      {allPassed && (
        <div className="flex items-center gap-2 rounded-control border border-success/30 bg-success-soft px-4 py-3">
          <CheckCircle className="h-4 w-4 text-success-ink" />
          <p className="text-body-sm text-success-ink font-medium">All checks passed — your data looks good!</p>
        </div>
      )}
    </>
  );
}

function IssueList({ issues, tone }: { issues: ValidationIssue[]; tone: string }) {
  return (
    <ul className="space-y-2 pl-6">
      {issues.map(issue => (
        <li key={issue.id} data-issue={issue.id}>
          <p className={cn('text-body-sm font-medium', tone)}>{issue.title}</p>
          <p className={cn('text-caption', tone)}>{issue.detail}</p>
        </li>
      ))}
    </ul>
  );
}
