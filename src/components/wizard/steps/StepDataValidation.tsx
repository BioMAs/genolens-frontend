'use client';

import { useProjectDatasets } from '@/hooks/useProjectData';
import { Dataset } from '@/types';
import QCDashboard from '@/components/QCDashboard';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { DataCheckSummary, useDataCheck } from '@/components/new-analysis/DataCheck';

interface StepDataValidationProps {
  projectId: string;
  matrixDatasetId: string;
  samplesDatasetId: string;
  /** Grouping column picked in the contrast builder; null for an uploaded contrast file. */
  conditionColumn?: string | null;
  onContinue: () => void;
  onBack: () => void;
}

export default function StepDataValidation({
  projectId,
  matrixDatasetId,
  samplesDatasetId,
  conditionColumn = null,
  onContinue,
  onBack,
}: StepDataValidationProps) {
  const { data: datasets = [] } = useProjectDatasets(projectId);

  // Same rules (and sample-sheet cache entry) as the ContrastBuilder in the next step.
  const check = useDataCheck({ datasets, matrixDatasetId, samplesDatasetId, conditionColumn });
  const { matrixDs, samplesDs, isMatrixReady, report } = check;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-heading text-primary">Data Validation & QC</h2>
        <p className="mt-1 text-body-sm text-secondary">
          Review the quality metrics for your uploaded files before running the analysis.
        </p>
      </div>

      {/* Dataset status summary */}
      <div className="grid gap-3 sm:grid-cols-2">
        <DatasetStatusRow label="Count Matrix"   dataset={matrixDs} />
        <DatasetStatusRow label="Sample Metadata" dataset={samplesDs} />
      </div>

      <DataCheckSummary check={check} />

      {/* QC Dashboard */}
      {isMatrixReady ? (
        <div className="rounded-card bg-surface p-4 shadow-sm">
          <h3 className="mb-4 text-body-sm font-semibold text-primary">Library Size & Quality Metrics</h3>
          <QCDashboard datasets={datasets} />
        </div>
      ) : (
        <div className="rounded-card bg-surface-2 p-8 text-center text-body-sm text-muted">
          Processing matrix… QC charts will appear here once ready.
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-control border border-strong px-4 py-2 text-body-sm font-medium text-primary hover:bg-hover"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={onContinue}
          disabled={report.blocking}
          title={report.blocking ? 'Fix the sample mismatch above to continue' : undefined}
          className="inline-flex items-center gap-2 rounded-control bg-accent px-5 py-2.5 text-body-sm font-semibold text-on-accent shadow hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-accent"
        >
          Continue to Settings
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Small helpers ────────────────────────────────────────────────────────────
function DatasetStatusRow({ label, dataset }: { label: string; dataset: Dataset | undefined }) {
  if (!dataset) {
    return (
      <div className="flex items-center gap-3 rounded-control bg-surface-2 px-4 py-3">
        <div className="h-2 w-2 rounded-pill bg-hover" />
        <p className="text-body-sm text-muted">{label} — not uploaded</p>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    READY:      'bg-success',
    PROCESSING: 'bg-info animate-pulse',
    PENDING:    'bg-warning animate-pulse',
    FAILED:     'bg-danger',
  };

  const statusLabels: Record<string, string> = {
    READY:      'Ready',
    PROCESSING: 'Processing…',
    PENDING:    'Queued',
    FAILED:     'Failed',
  };

  return (
    <div className="flex items-center gap-3 rounded-control bg-surface px-4 py-3">
      <div className={cn(
             'h-2 w-2 rounded-pill shrink-0',
             statusColors[dataset.status] ?? 'bg-hover',
           )} />
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-primary">{label}</p>
        <p className="text-caption text-muted truncate">{dataset.name} · {statusLabels[dataset.status] ?? dataset.status}</p>
      </div>
    </div>
  );
}
