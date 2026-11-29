'use client';

/**
 * D'où viennent les comptes : un fichier envoyé, ou une série publique importée de NCBI GEO (qui
 * apporte aussi la feuille d'échantillons).
 *
 * Sorti tel quel de `StepUploadFiles`.
 */

import { Database, UploadCloud } from 'lucide-react';
import { cn } from '@/lib/cn';

export type SourceMode = 'upload' | 'geo';

export default function SourceToggle({
  mode,
  onChange,
}: {
  mode: SourceMode;
  onChange: (mode: SourceMode) => void;
}) {
  return (
    <div className="inline-flex rounded-control bg-surface-2 p-1">
      <button
        type="button"
        onClick={() => onChange('upload')}
        className={cn(
          'flex items-center gap-2 rounded-sm px-3 py-1.5 text-body-sm font-medium transition-colors',
          mode === 'upload' ? 'bg-surface text-accent-ink shadow-sm' : 'text-secondary hover:text-primary',
        )}
      >
        <UploadCloud className="h-4 w-4" />
        Upload files
      </button>
      <button
        type="button"
        onClick={() => onChange('geo')}
        className={cn(
          'flex items-center gap-2 rounded-sm px-3 py-1.5 text-body-sm font-medium transition-colors',
          mode === 'geo' ? 'bg-surface text-accent-ink shadow-sm' : 'text-secondary hover:text-primary',
        )}
      >
        <Database className="h-4 w-4" />
        Import from GEO
      </button>
    </div>
  );
}
