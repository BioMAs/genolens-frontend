'use client';

/**
 * Les comparaisons : construites à partir des conditions de la feuille d'échantillons
 * (`ContrastBuilder`, par défaut), un fichier de contrastes envoyé à la place, ou un plan à
 * plusieurs facteurs (`DesignBuilder`, module scientifique).
 *
 * Sorti de `StepUploadFiles` sans changer de requête : le constructeur écrit le même fichier de
 * contrastes, la carte envoie le même `POST /datasets/upload`. Un fichier envoyé ne dit pas sur
 * quelle colonne il porte : `onUploaded` n'en donne pas, et le pipeline retombe sur ses alias.
 *
 * Un seul mode porte les comparaisons à la fois. Changer de mode le dit à la page
 * (`onModeChange`) et, en quittant « Several factors », retire le plan que le constructeur avait
 * signalé (`onDesign(null)`, `onDesignChecking(false)`). Le constructeur de plans n'est monté
 * qu'avec le module : sans lui, le bloc verrouillé le remplace et rien n'est demandé au serveur ; et
 * tant que le profil n'est pas arrivé (`designAccessLoaded`), ni l'un ni l'autre : on ne montre pas
 * un verrou à qui a le module.
 *
 * `title` occupe la ligne du sélecteur de mode (l'assistant y met son intertitre) ; `bodyRef`
 * désigne le constructeur ou la carte, pour qu'une page puisse y porter le focus.
 */

import React, { useState } from 'react';
import ContrastBuilder from '@/components/new-analysis/ContrastBuilder';
import DesignBuilder from '@/components/new-analysis/design/DesignBuilder';
import LockedPart from '@/components/reading/LockedPart';
import { cn } from '@/lib/cn';
import { Dataset, DesignSpec } from '@/types';
import DatasetUploadCard from './DatasetUploadCard';
import { UPLOAD_SLOTS } from './uploadSlots';

export type ComparisonsMode = 'builder' | 'upload' | 'design';

const MODES: Array<{ value: ComparisonsMode; label: string }> = [
  { value: 'builder', label: 'Build' },
  { value: 'upload', label: 'Upload a file' },
  { value: 'design', label: 'Several factors' },
];

interface ComparisonsInputProps {
  projectId: string;
  /** The count table; the design builder reads the samples that are in it. */
  matrixDatasetId: string | null;
  samplesDatasetId: string | null;
  samplesReady: boolean;
  contrastsDatasetId: string | null;
  contrastsDataset: Dataset | undefined;
  /** The module that unlocks "Several factors" (`useModuleAccess().science`). */
  canUseDesign: boolean;
  /** The profile that says whether the module is there has arrived (`useModuleAccess().loaded`). */
  designAccessLoaded: boolean;
  onUploaded: (datasetId: string, projectId: string) => void;
  onBuilt: (datasetId: string, conditionColumn: string) => void;
  /** A design the server accepts and that holds a contrast, or `null` (none, or withdrawn). */
  onDesign: (spec: DesignSpec | null) => void;
  /** The design builder waits for the server's answer: `null` from `onDesign` then means "not yet". */
  onDesignChecking?: (checking: boolean) => void;
  /** The mode changed: the page decides what it keeps of what the previous one produced. */
  onModeChange: (mode: ComparisonsMode) => void;
  resolveProjectId?: () => Promise<string | null>;
  title?: React.ReactNode;
  bodyRef?: React.Ref<HTMLDivElement>;
}

export default function ComparisonsInput({
  projectId,
  matrixDatasetId,
  samplesDatasetId,
  samplesReady,
  contrastsDatasetId,
  contrastsDataset,
  canUseDesign,
  designAccessLoaded,
  onUploaded,
  onBuilt,
  onDesign,
  onDesignChecking,
  onModeChange,
  resolveProjectId,
  title,
  bodyRef,
}: ComparisonsInputProps) {
  // Comparisons can be built from the sample sheet conditions (default), uploaded as a file, or
  // come from a multi-factor design.
  const [mode, setMode] = useState<ComparisonsMode>('builder');

  const switchMode = (next: ComparisonsMode) => {
    if (next === mode) return;
    // The design builder reports a spec while it is mounted and says nothing when it goes: the
    // spec it last reported is withdrawn here.
    if (mode === 'design') {
      onDesign(null);
      onDesignChecking?.(false);
    }
    setMode(next);
    onModeChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {title ?? <span />}
        <div
          role="group"
          aria-label="How to set the comparisons"
          className="inline-flex rounded-control bg-surface-2 p-1"
        >
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={mode === option.value}
              onClick={() => switchMode(option.value)}
              className={cn(
                'rounded-sm px-3 py-1.5 text-caption font-medium transition-colors',
                mode === option.value
                  ? 'bg-surface text-accent-ink shadow-sm'
                  : 'text-secondary hover:text-primary'
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={bodyRef} tabIndex={-1} className="outline-none">
        {mode === 'design' ? (
          canUseDesign ? (
            <DesignBuilder
              projectId={projectId}
              matrixDatasetId={matrixDatasetId}
              // A sheet still being read cannot be checked: the builder waits for it.
              samplesDatasetId={samplesReady ? samplesDatasetId : null}
              onChange={onDesign}
              onCheckingChange={onDesignChecking}
              // One factor with no adjustment is the Build mode's job.
              onUseBuilder={() => switchMode('builder')}
            />
          ) : designAccessLoaded ? (
            <LockedPart
              module="science"
              title="Multi-factor designs"
              body="Compare several factors at once, such as treatment and time, and adjust for pairing or covariates, in a single analysis. Your plan does not include it."
            />
          ) : (
            <p role="status" className="rounded-control bg-surface-2 px-4 py-6 text-center text-body-sm text-secondary">
              Checking your plan…
            </p>
          )
        ) : contrastsDatasetId || mode === 'upload' ? (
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
