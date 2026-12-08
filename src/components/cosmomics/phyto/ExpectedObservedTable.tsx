'use client';

import { useId, useMemo, useState } from 'react';
import type { PhytoPayload } from '@/types/phyto';
import { asDoi, formatLog2FC, formatQ, splitRefs } from './phytoFormat';

type Section = PhytoPayload['section_expected_vs_observed'];

const ALL = '';

function Expected({ value }: { value: string }) {
  if (value === 'up') return <>↑ up</>;
  if (value === 'down') return <>↓ down</>;
  return <span className="text-muted">—</span>;
}

function Sources({ refs }: { refs: string }) {
  const list = splitRefs(refs);
  if (!list.length) return <span className="text-muted">—</span>;
  return (
    <span className="flex flex-col gap-1">
      {list.map((ref) => {
        const doi = asDoi(ref);
        return doi ? (
          <a
            key={ref}
            href={`https://doi.org/${doi}`}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-accent-ink underline-offset-2 hover:underline"
          >
            {doi}
          </a>
        ) : (
          <span key={ref} className="break-all">
            {ref}
          </span>
        );
      })}
    </span>
  );
}

function SummaryLine({ summary }: { summary: Section['summary'] }) {
  const missing = summary.organisms_missing ?? [];
  return (
    <p className="text-body-sm text-secondary" data-testid="phyto-expected-summary">
      <span className="font-semibold text-primary">{summary.n_compounds_with_skin_evidence}</span> compound
      {summary.n_compounds_with_skin_evidence === 1 ? '' : 's'} with skin evidence ·{' '}
      <span className="font-semibold text-primary">
        {summary.consistent} / {summary.directional_predictions_testable}
      </span>{' '}
      testable predictions consistent · {summary.opposite} opposite · {summary.not_reproduced} not reproduced ·{' '}
      {missing.length ? <>organisms missing: {missing.join(', ')}</> : 'no organism missing'}
    </p>
  );
}

/** What the literature expects of each organism's compounds against what the comparison shows. */
export default function ExpectedObservedTable({ section }: { section: Section }) {
  const [organism, setOrganism] = useState(ALL);
  const [gene, setGene] = useState('');
  const [reading, setReading] = useState(ALL);
  const orgId = useId();
  const geneId = useId();
  const readingId = useId();

  const organisms = useMemo(() => Array.from(new Set(section.rows.map((r) => r.organism))).sort(), [section.rows]);
  const readings = useMemo(
    () => Array.from(new Set(section.rows.map((r) => r.reading).filter(Boolean))).sort(),
    [section.rows],
  );

  const rows = useMemo(() => {
    const needle = gene.trim().toLowerCase();
    return section.rows.filter(
      (r) =>
        (organism === ALL || r.organism === organism) &&
        (reading === ALL || r.reading === reading) &&
        (!needle || r.gene.toLowerCase().includes(needle)),
    );
  }, [section.rows, organism, reading, gene]);

  const control = 'h-9 rounded-control border border-line bg-surface px-2 text-body-sm text-primary';

  return (
    <div className="space-y-3">
      <SummaryLine summary={section.summary} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={orgId} className="text-caption text-secondary">
            Organism
          </label>
          <select id={orgId} value={organism} onChange={(e) => setOrganism(e.target.value)} className={control}>
            <option value={ALL}>All organisms</option>
            {organisms.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={geneId} className="text-caption text-secondary">
            Gene
          </label>
          <input
            id={geneId}
            type="search"
            value={gene}
            onChange={(e) => setGene(e.target.value)}
            placeholder="e.g. COL1A1"
            className={control}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={readingId} className="text-caption text-secondary">
            Reading
          </label>
          <select id={readingId} value={reading} onChange={(e) => setReading(e.target.value)} className={control}>
            <option value={ALL}>All readings</option>
            {readings.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <p className="ml-auto text-caption text-muted" aria-live="polite">
          {rows.length} of {section.rows.length} rows
        </p>
      </div>
      <div className="max-h-[32rem] overflow-auto rounded-card border border-line">
        <table className="w-full min-w-[860px] text-caption">
          <caption className="sr-only">
            Expected versus observed regulation of the target genes of each organism&apos;s compounds
          </caption>
          <thead className="sticky top-0 bg-surface-2 text-left text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-2 py-1.5">Organism</th>
              <th scope="col" className="px-2 py-1.5">Compound</th>
              <th scope="col" className="px-2 py-1.5">Gene</th>
              <th scope="col" className="px-2 py-1.5">Evidence</th>
              <th scope="col" className="px-2 py-1.5">Expected</th>
              <th scope="col" className="px-2 py-1.5 text-right">Observed (log2FC)</th>
              <th scope="col" className="px-2 py-1.5">Reading</th>
              <th scope="col" className="px-2 py-1.5">Sources</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={`${r.organism}|${r.compound}|${r.gene}|${r.axis}|${i}`}
                className="border-t border-line align-top text-primary"
              >
                <td className="px-2 py-1.5 italic">{r.organism}</td>
                <td className="px-2 py-1.5">
                  {r.compound}
                  {r.compound_flag && <span className="block text-[11px] text-muted">{r.compound_flag}</span>}
                </td>
                <th scope="row" className="px-2 py-1.5 text-left font-mono font-normal">
                  {r.gene}
                </th>
                <td className="px-2 py-1.5">
                  {r.evidence}
                  {r.pchembl !== null && r.pchembl !== undefined && (
                    <span className="block text-[11px] text-muted">pChEMBL {r.pchembl}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5">
                  <Expected value={r.expected} />
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                  {formatLog2FC(r.log2FC)}
                  {r.padj !== null && r.padj !== undefined && (
                    <span className="block text-[11px] text-muted">padj {formatQ(r.padj)}</span>
                  )}
                </td>
                <td className="px-2 py-1.5">{r.reading}</td>
                <td className="px-2 py-1.5">
                  <Sources refs={r.occurrence_refs} />
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={8} className="px-2 py-6 text-center text-muted">
                  No row matches these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
