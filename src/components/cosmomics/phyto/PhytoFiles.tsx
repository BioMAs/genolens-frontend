'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import type { PhytoPayload, PhytoResultSummary } from '@/types/phyto';
import { downloadPhytoFile } from '@/hooks/usePhytoAddon';

interface FileLink {
  key: string;
  label: string;
  url: string;
  filename: string;
}

/** The only files offered: the three tables and two figures the API lists for the result shown. */
export function phytoFiles(shown: PhytoResultSummary, stem: string): FileLink[] {
  const files: FileLink[] = [];
  const t = shown.tables;
  if (t?.expected_vs_observed)
    files.push({
      key: 'expected',
      label: 'Expected vs observed (CSV)',
      url: t.expected_vs_observed,
      filename: `${stem}_expected_vs_observed.csv`,
    });
  if (t?.connectivity_best_per_reference)
    files.push({
      key: 'connectivity',
      label: 'Connectivity, best per reference (CSV)',
      url: t.connectivity_best_per_reference,
      filename: `${stem}_connectivity_best_per_reference.csv`,
    });
  if (t?.claims_map_positions)
    files.push({
      key: 'positions',
      label: 'Claims map positions (CSV)',
      url: t.claims_map_positions,
      filename: `${stem}_claims_map_positions.csv`,
    });
  const f = shown.figures;
  if (f?.proximity_map)
    files.push({ key: 'figA', label: 'Figure A (SVG)', url: f.proximity_map, filename: `${stem}_proximity_map.svg` });
  if (f?.claims_map)
    files.push({ key: 'figB', label: 'Figure B (SVG)', url: f.claims_map, filename: `${stem}_claims_map.svg` });
  return files;
}

export function PhytoDownloads({ shown, stem }: { shown: PhytoResultSummary; stem: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const files = phytoFiles(shown, stem);
  if (!files.length) return null;

  const save = async (file: FileLink) => {
    setBusy(file.key);
    setFailed(null);
    try {
      await downloadPhytoFile(file.url, file.filename);
    } catch {
      setFailed(file.label);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-1">
      <p className="text-caption font-semibold text-secondary">Downloads</p>
      <ul className="flex flex-wrap gap-2">
        {files.map((file) => (
          <li key={file.key}>
            <button
              type="button"
              onClick={() => save(file)}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-1 text-caption text-primary hover:bg-hover disabled:opacity-60"
            >
              {busy === file.key ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden />
              )}
              {file.label}
            </button>
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="text-caption text-danger">
          {failed}: the download failed. Please try again.
        </p>
      )}
    </div>
  );
}

export function PhytoTraceability({ shown, meta }: { shown: PhytoResultSummary; meta: PhytoPayload['meta'] }) {
  const licences = Object.entries(meta.licences ?? {});
  return (
    <footer className="space-y-1 border-t border-line pt-3 text-caption text-muted" aria-label="Traceability">
      <p>
        Referential {meta.referential_version || shown.params.referential_version || '—'} · signature database{' '}
        {meta.signature_db_version || shown.params.signature_db_version || '—'}
        {shown.params.module_version ? ` · module ${shown.params.module_version}` : ''} ·{' '}
        {shown.origin === 'imported' ? 'imported result' : 'computed result'}
        {shown.finished_at ? ` · ${new Date(shown.finished_at).toISOString().slice(0, 10)}` : ''}
      </p>
      <p>
        Query genes: {meta.query_genes_up} up, {meta.query_genes_down} down (of {meta.deg_up} up and {meta.deg_down}{' '}
        down DEGs) · cell model {meta.cell_model || '—'}
      </p>
      {licences.length > 0 && (
        <p>
          Licences:{' '}
          {licences.map(([source, licence], i) => (
            <span key={source}>
              {i > 0 && ' · '}
              {source}: {licence}
            </span>
          ))}
        </p>
      )}
    </footer>
  );
}
