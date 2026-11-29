'use client';

import { useState } from 'react';
import { useProjectDatasets } from '@/hooks/useProjectData';
import { DatasetStatus } from '@/types';
import { ChevronRight } from 'lucide-react';
import GeoImportPanel from '@/components/new-analysis/GeoImportPanel';
import ComparisonsInput from '@/components/new-analysis/ComparisonsInput';
import DatasetUploadCard from '@/components/new-analysis/DatasetUploadCard';
import FileFormatReference from '@/components/new-analysis/FileFormatReference';
import SourceToggle from '@/components/new-analysis/SourceToggle';
import { UPLOAD_SLOTS } from '@/components/new-analysis/uploadSlots';

// Les cartes, la bascule GEO, les comparaisons et la référence des formats vivent dans
// `components/new-analysis/` : la nouvelle analyse sur une page les range en trois blocs, avec les
// mêmes requêtes. L'assistant les assemble ici comme avant, jusqu'à sa suppression.
export { FORMAT_EXAMPLES } from '@/components/new-analysis/uploadSlots';

const SUB_STEPS = [UPLOAD_SLOTS.matrix, UPLOAD_SLOTS.samples, UPLOAD_SLOTS.contrasts];

// ─── Props ───────────────────────────────────────────────────────────────────
interface StepUploadFilesProps {
  projectId: string;
  /** IDs of already-uploaded datasets passed in from wizard state */
  matrixDatasetId: string | null;
  samplesDatasetId: string | null;
  contrastsDatasetId: string | null;
  /** Condition column of a contrast file built in the wizard; null for an uploaded file. */
  conditionColumn: string | null;
  onComplete: (ids: {
    matrixDatasetId: string;
    samplesDatasetId: string;
    contrastsDatasetId: string;
    conditionColumn: string | null;
  }) => void;
}

// ─── Main step component ──────────────────────────────────────────────────────
export default function StepUploadFiles({
  projectId,
  matrixDatasetId,
  samplesDatasetId,
  contrastsDatasetId,
  conditionColumn,
  onComplete,
}: StepUploadFilesProps) {
  const { data: datasets = [], refetch } = useProjectDatasets(projectId);

  // Track newly uploaded dataset IDs (override wizard state when re-uploading)
  const [localMatrix,    setLocalMatrix]    = useState<string | null>(matrixDatasetId);
  const [localSamples,   setLocalSamples]   = useState<string | null>(samplesDatasetId);
  const [localContrasts, setLocalContrasts] = useState<string | null>(contrastsDatasetId);
  const [localConditionColumn, setLocalConditionColumn] = useState<string | null>(conditionColumn);

  // Matrix + sample sheet can be uploaded manually or imported from a public GEO series.
  const [sourceMode, setSourceMode] = useState<'upload' | 'geo'>('upload');

  const handleGeoImported = (ids: { matrixDatasetId: string; samplesDatasetId: string }) => {
    setLocalMatrix(ids.matrixDatasetId);
    setLocalSamples(ids.samplesDatasetId);
    setSourceMode('upload');
    refetch();
  };

  const getDataset = (id: string | null) =>
    id ? datasets.find(d => d.id === id) : undefined;

  const matrixDs    = getDataset(localMatrix);
  const samplesDs   = getDataset(localSamples);
  const contrastsDs = getDataset(localContrasts);

  const allReady = (
    matrixDs?.status    === DatasetStatus.READY &&
    samplesDs?.status   === DatasetStatus.READY &&
    contrastsDs?.status === DatasetStatus.READY
  );

  const activeSubStep = !localMatrix ? 0 : !localSamples ? 1 : !localContrasts ? 2 : -1;

  const handleUploaded = (key: 'matrix' | 'samples' | 'contrasts') => (datasetId: string) => {
    if (key === 'matrix')    setLocalMatrix(datasetId);
    if (key === 'samples')   setLocalSamples(datasetId);
    if (key === 'contrasts') {
      setLocalContrasts(datasetId);
      // An uploaded contrast file does not say which column it was built on:
      // the pipeline falls back to its alias detection.
      setLocalConditionColumn(null);
    }
    refetch();
  };

  const handleContrastsBuilt = (datasetId: string, column: string) => {
    setLocalContrasts(datasetId);
    setLocalConditionColumn(column);
    refetch();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-heading text-primary">Upload your data files</h2>
        <p className="mt-1 text-body-sm text-secondary">
          Upload your count matrix and sample sheet, then build the comparisons from the sample
          conditions (or upload a contrast file). Each file is validated automatically.
        </p>
      </div>

      {/* Data source toggle: manual upload vs GEO import */}
      <SourceToggle mode={sourceMode} onChange={setSourceMode} />

      {sourceMode === 'geo' ? (
        <GeoImportPanel projectId={projectId} onImported={handleGeoImported} />
      ) : (
      <>
      {/* Matrix + sample sheet upload cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        {SUB_STEPS.slice(0, 2).map((config, idx) => {
          const datasetId = idx === 0 ? localMatrix : localSamples;
          const dataset   = getDataset(datasetId);
          return (
            <DatasetUploadCard
              key={config.key}
              config={config}
              projectId={projectId}
              dataset={dataset}
              isActive={idx <= activeSubStep || !!datasetId}
              onUploaded={handleUploaded(config.key)}
            />
          );
        })}
      </div>

      {/* Comparisons: build from sample sheet conditions (default) or upload a contrast file */}
      <ComparisonsInput
        projectId={projectId}
        samplesDatasetId={localSamples}
        samplesReady={samplesDs?.status === DatasetStatus.READY}
        contrastsDatasetId={localContrasts}
        contrastsDataset={contrastsDs}
        onUploaded={handleUploaded('contrasts')}
        onBuilt={handleContrastsBuilt}
        title={<h3 className="text-body-sm font-semibold text-primary">Comparisons</h3>}
      />

      {/* File format reference */}
      <FileFormatReference />

      {/* Continue button */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!allReady}
          onClick={() => {
            if (localMatrix && localSamples && localContrasts) {
              onComplete({
                matrixDatasetId: localMatrix,
                samplesDatasetId: localSamples,
                contrastsDatasetId: localContrasts,
                conditionColumn: localConditionColumn,
              });
            }
          }}
          className="inline-flex items-center gap-2 rounded-control bg-accent px-5 py-2.5 text-body-sm font-semibold text-on-accent shadow hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Continue to Data Validation
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      </>
      )}
    </div>
  );
}
