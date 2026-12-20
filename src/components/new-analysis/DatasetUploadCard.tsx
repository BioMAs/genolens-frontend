'use client';

/**
 * La carte d'envoi d'un fichier (dépôt ou « Choose file »), et son état une fois envoyé : en cours
 * de lecture, prêt, en échec.
 *
 * Sortie de `StepUploadFiles` (`UploadCardWithProjectId`) sans changer la requête : le même
 * `POST /datasets/upload`, multipart, avec `file`, `name`, `dataset_type` et `project_id`.
 *
 * Un seul ajout, `resolveProjectId` : la nouvelle analyse peut nommer une étude qui n'existe pas
 * encore, et ne la crée qu'au premier fichier choisi (jamais à l'ouverture de la page). La carte
 * demande alors l'étude juste avant l'envoi ; `null` veut dire qu'elle n'a pas pu être obtenue —
 * la page dit pourquoi — et rien ne part. Sans `resolveProjectId`, la carte envoie dans
 * `projectId`, comme avant.
 */

import React, { useCallback, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle, Clock, Upload } from 'lucide-react';
import api from '@/utils/api';
import { cn } from '@/lib/cn';
import { checkContrastFile } from '@/lib/contrastHeader';
import { Dataset, DatasetStatus } from '@/types';
import { ALLOWED_EXT, MAX_UPLOAD_BYTES, type UploadSlot } from './uploadSlots';

interface DatasetUploadCardProps {
  config: UploadSlot;
  projectId: string;
  dataset: Dataset | undefined;
  isActive: boolean;
  /** Le jeu créé, et l'étude qui l'a reçu (celle que `resolveProjectId` a pu créer). */
  onUploaded: (datasetId: string, projectId: string) => void;
  /** L'étude où envoyer, obtenue au moment de l'envoi ; `null` arrête l'envoi. */
  resolveProjectId?: () => Promise<string | null>;
}

export default function DatasetUploadCard({
  config,
  projectId,
  dataset,
  isActive,
  onUploaded,
  resolveProjectId,
}: DatasetUploadCardProps) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Non-blocking: a contrast header the pipeline cannot read. Kept after upload so it
  // is still visible next to the Continue button.
  const [headerWarning, setHeaderWarning] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const uploadFile = useCallback(async (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('This file is larger than the 500 MB upload limit. Export it as TSV or split it into smaller files.');
      return;
    }
    const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
    if (!ALLOWED_EXT.some((allowedExt) => allowedExt === ext)) {
      setError(`Unsupported file type. Use: ${ALLOWED_EXT.join(', ')}`);
      return;
    }
    setError(null);
    // L'étude d'abord, après le contrôle d'extension : un fichier refusé ne crée rien.
    let target = projectId;
    if (resolveProjectId) {
      setUploading(true);
      const resolved = await resolveProjectId();
      if (!resolved) {
        setUploading(false);
        return;
      }
      target = resolved;
    }
    if (config.key === 'contrasts') {
      setHeaderWarning(await checkContrastFile(file).catch(() => null));
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('name', config.datasetName);
      form.append('dataset_type', config.type);
      form.append('project_id', target);
      const res = await api.post<{ dataset_id: string; message: string; status: string }>(
        '/datasets/upload',
        form,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
        }
      );
      onUploaded(res.data.dataset_id, target);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 413) {
        setError('This file is larger than the server upload limit. Export it as TSV or split it into smaller files.');
        return;
      }
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d: { msg?: string }) => d.msg ?? JSON.stringify(d)).join('; ')
        : typeof detail === 'string'
          ? detail
          : 'Upload failed. Please try again.';
      setError(msg);
    } finally {
      setUploading(false);
    }
  }, [config, projectId, onUploaded, resolveProjectId]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
  };

  const card = renderCard();
  if (!headerWarning) return card;
  return (
    <div className="space-y-2">
      {card}
      <div
        role="alert"
        className="flex items-start gap-2 rounded-control border border-warning/30 bg-warning-soft px-4 py-3 text-caption text-warning-ink"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <p>{headerWarning}</p>
      </div>
    </div>
  );

  function renderCard() {
    const status = dataset?.status;

    if (status === DatasetStatus.READY) {
      return (
        <div className="flex items-center gap-3 rounded-control border border-success/30 bg-success-soft px-4 py-3">
          <CheckCircle className="h-5 w-5 text-success-ink shrink-0" />
          <div className="min-w-0">
            <p className="text-body-sm font-semibold text-success-ink">{config.label}</p>
            <p className="text-caption text-success-ink truncate">{dataset?.name}</p>
            <button
              type="button"
              className="mt-1 text-micro text-success-ink underline"
              onClick={() => inputRef.current?.click()}
            >
              Replace file
            </button>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,.xls"
            className="hidden"
            onChange={handleChange}
          />
        </div>
      );
    }

    if (status === DatasetStatus.PROCESSING || status === DatasetStatus.PENDING) {
      return (
        <div className="flex items-center gap-3 rounded-control border border-info/30 bg-info-soft px-4 py-3">
          <Clock className="h-5 w-5 text-info-ink animate-spin shrink-0" />
          <div>
            <p className="text-body-sm font-semibold text-info-ink">{config.label}</p>
            <p className="text-caption text-info-ink">Processing… this may take a moment.</p>
          </div>
        </div>
      );
    }

    if (status === DatasetStatus.FAILED) {
      return (
        <div className="flex flex-col gap-2 rounded-control border border-danger/30 bg-danger-soft px-4 py-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-danger-ink shrink-0" />
            <div>
              <p className="text-body-sm font-semibold text-danger-ink">{config.label} — processing failed</p>
              <p className="text-caption text-danger-ink">{dataset?.error_message ?? 'Unknown error'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="self-start rounded-sm bg-danger-soft px-3 py-1 text-caption font-medium text-danger-ink hover:bg-danger/20"
          >
            Try a different file
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,.xls"
            className="hidden"
            onChange={handleChange}
          />
        </div>
      );
    }

    // Not uploaded yet
    return (
      <div
        className={cn(
          'rounded-card border-2 transition-colors',
          isActive ? dragging ? 'border-accent bg-accent-soft' : 'border-dashed border-accent-ring bg-surface hover:border-accent hover:bg-accent-soft' : 'border-dashed border-line bg-surface-2 opacity-60 pointer-events-none',
          'p-5',
        )}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <div className="flex flex-col items-center text-center gap-2">
          <div className={cn('rounded-pill p-2', isActive ? 'bg-accent-soft' : 'bg-surface-2')}>
            {uploading
              ? <Clock className="h-5 w-5 text-accent-ink animate-spin" />
              : <Upload className={cn('h-5 w-5', isActive ? 'text-accent-ink' : 'text-muted')} />}
          </div>
          <div>
            <p className={cn('text-body-sm font-semibold', isActive ? 'text-primary' : 'text-muted')}>
              {config.label}
            </p>
            <p className="text-caption text-muted mt-1">{config.description}</p>
          </div>
          {isActive && !uploading && (
            <>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="mt-1 rounded-sm bg-accent px-3 py-1.5 text-caption font-semibold text-on-accent hover:bg-accent-hover"
              >
                Choose file
              </button>
              <p className="text-micro text-muted">{config.hint}</p>
              <p className="text-micro text-muted">Maximum file size: 500 MB</p>
            </>
          )}
          {uploading && <p className="text-caption text-accent-ink">Uploading…</p>}
          {error && <p className="text-caption text-danger-ink mt-1">{error}</p>}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls"
          className="hidden"
          onChange={handleChange}
        />
      </div>
    );
  }
}
