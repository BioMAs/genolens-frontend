'use client';

import { useId, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { PhytoReviewFlag } from '@/types/phyto';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/utils/plan';
import { FLAG_BG, FLAG_BORDER, formatDate, formatQ } from './phytoFormat';

interface Props {
  flag: PhytoReviewFlag;
  decision: string | null;
  decidedAt: string | null;
  canDecide: boolean;
  onRecord: (decision: string) => void;
  recording: boolean;
  recordError: unknown;
}

/** A positioning result a person must look at before the dossier leaves, and their decision. */
export default function ReviewFlagBanner({
  flag,
  decision,
  decidedAt,
  canDecide,
  onRecord,
  recording,
  recordError,
}: Props) {
  const [draft, setDraft] = useState(decision ?? '');
  const fieldId = useId();
  const recorded = decision && decidedAt ? `Recorded on ${formatDate(decidedAt)}` : decision ? 'Recorded' : null;

  return (
    <section
      aria-label="Review flag"
      className="rounded-card border p-4 text-body-sm text-[#3B1B18]"
      style={{ background: FLAG_BG, borderColor: FLAG_BORDER }}
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-[#B42318]" aria-hidden />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold">
            Review flag{flag.type ? <span className="font-normal"> — {flag.type}</span> : null}
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {flag.references.map((ref, i) => (
              <li key={`${ref}-${i}`}>
                {ref} <span className="tabular-nums">(q {formatQ(flag.q[i])})</span>
              </li>
            ))}
          </ul>
          {flag.shared_genes_example.length > 0 && (
            <p>
              Shared genes, for example: <span className="font-mono">{flag.shared_genes_example.join(', ')}</span>
            </p>
          )}
          <p>
            <span className="font-semibold">Suggested action: </span>
            {flag.suggested_action}
          </p>

          <div className="border-t pt-2" style={{ borderColor: FLAG_BORDER }}>
            <p className="font-semibold">Decision</p>
            {canDecide ? (
              <form
                className="mt-1 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft.trim()) onRecord(draft.trim());
                }}
              >
                <label htmlFor={fieldId} className="sr-only">
                  Decision on the review flag
                </label>
                <textarea
                  id={fieldId}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={3}
                  placeholder="What was decided, and why"
                  className="w-full rounded-control border border-line bg-surface p-2 text-body-sm text-primary"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" size="sm" disabled={recording || !draft.trim()}>
                    {recording && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                    Record decision
                  </Button>
                  {recorded && <span className="text-caption">{recorded}</span>}
                </div>
                {recordError ? (
                  <p role="alert" className="text-caption text-[#B42318]">
                    {apiErrorMessage(recordError) ?? 'The decision could not be recorded.'}
                  </p>
                ) : null}
              </form>
            ) : decision ? (
              <p className="mt-1">
                {decision}
                {recorded && <span className="block text-caption opacity-80">{recorded}</span>}
              </p>
            ) : (
              <p className="mt-1 italic">Awaiting the CSO / project lead decision.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
