'use client';

/**
 * Les comparaisons : construites à partir des conditions de la feuille d'échantillons
 * (`ContrastBuilder`, par défaut), ou un fichier de contrastes envoyé à la place.
 *
 * Sorti de `StepUploadFiles` sans changer de requête : le constructeur écrit le même fichier de
 * contrastes, la carte envoie le même `POST /datasets/upload`. Un fichier envoyé ne dit pas sur
 * quelle colonne il porte : `onUploaded` n'en donne pas, et le pipeline retombe sur ses alias.
 *
 * `title` occupe la ligne du bouton de bascule (l'assistant y met son intertitre) ; `bodyRef`
 * désigne le constructeur ou la carte, pour qu'une page puisse y porter le focus.
 */

import React, { useState } from 'react';
import ContrastBuilder from '@/components/new-analysis/ContrastBuilder';
import { Dataset } from '@/types';
import DatasetUploadCard from './DatasetUploadCard';
import { UPLOAD_SLOTS } from './uploadSlots';

interface ComparisonsInputProps {
  projectId: string;
  samplesDatasetId: string | null;
  samplesReady: boolean;
  contrastsDatasetId: string | null;
  contrastsDataset: Dataset | undefined;
  onUploaded: (datasetId: string, projectId: string) => void;
  onBuilt: (datasetId: string, conditionColumn: string) => void;
  resolveProjectId?: () => Promise<string | null>;
  title?: React.ReactNode;
  bodyRef?: React.Ref<HTMLDivElement>;
}

export default function ComparisonsInput({
  projectId,
  samplesDatasetId,
  samplesReady,
  contrastsDatasetId,
  contrastsDataset,
  onUploaded,
  onBuilt,
  resolveProjectId,
  title,
  bodyRef,
}: ComparisonsInputProps) {
  // Comparisons can be built from the sample sheet conditions (default) or uploaded as a file.
  const [contrastMode, setContrastMode] = useState<'builder' | 'upload'>('builder');

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        {title ?? <span />}
        {!contrastsDatasetId && (
          <button
            type="button"
            onClick={() => setContrastMode(contrastMode === 'builder' ? 'upload' : 'builder')}
            className="text-caption font-medium text-accent-ink hover:text-accent-ink underline underline-offset-2"
          >
            {contrastMode === 'builder'
              ? 'Upload a contrast file instead'
              : 'Build comparisons from conditions instead'}
          </button>
        )}
      </div>

      <div ref={bodyRef} tabIndex={-1} className="outline-none">
        {(contrastsDatasetId || contrastMode === 'upload') ? (
          <DatasetUploadCard
            config={UPLOAD_SLOTS.contrasts}
            projectId={projectId}
            dataset={contrastsDataset}
            isActive
            onUploaded={onUploaded}
            resolveProjectId={resolveProjectId}
          />
        ) : (
          <ContrastBuilder
            projectId={projectId}
            samplesDatasetId={samplesDatasetId}
            samplesReady={samplesReady}
            onBuilt={onBuilt}
          />
        )}
      </div>
    </div>
  );
}
