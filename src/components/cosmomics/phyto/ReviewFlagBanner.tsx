'use client';

import { useId, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { PhytoReviewFlag } from '@/types/phyto';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/utils/plan';
import { formatDate, formatQ } from './phytoFormat';

interface Props {
  flag: PhytoReviewFlag;
  decision: string | null;
  decidedAt: string | null;
  canDecide: boolean;
  onRecord: (decision: string) => void;
  recording: boolean;
  recordError: unknown;
}

/** A positioning result worth a look, printed as is in the editorial report, with an optional note
 * for the project file. The note does not hold the report. */
export const REPORT_PRINTS_FLAG_TEXT =
  'The editorial report prints this flag and the suggested check; a note is optional and does not hold the report.';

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
    <section aria-label="Review flag" className="rounded-card border border-line bg-surface-2 p-4 text-body-sm text-primary">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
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

          <div className="border-t border-line pt-2">
            <p className="font-semibold">Note for the project file (optional)</p>
            <p className="text-caption text-secondary">{REPORT_PRINTS_FLAG_TEXT}</p>
            {canDecide ? (
              <form
                className="mt-1 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft.trim()) onRecord(draft.trim());
                }}
              >
                <label htmlFor={fieldId} className="sr-only">
                  Note on the review flag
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
                    Record note
                  </Button>
                  {recorded && <span className="text-caption">{recorded}</span>}
                </div>
                {recordError ? (
                  <p role="alert" className="text-caption text-danger">
                    {apiErrorMessage(recordError) ?? 'The note could not be recorded.'}
                  </p>
                ) : null}
              </form>
            ) : decision ? (
              <p className="mt-1">
                {decision}
                {recorded && <span className="block text-caption opacity-80">{recorded}</span>}
              </p>
            ) : (
              <p className="mt-1 italic">No note recorded.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
