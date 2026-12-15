'use client';

import { useId, useState } from 'react';
import type { PhytoPayload, PhytoReferenceRank } from '@/types/phyto';
import ActiveCard from './ActiveCard';
import { CLASS_DRUG, CLASS_NATURAL, CLASS_STIMULUS, classColor, formatQ } from './phytoFormat';

type Positioning = PhytoPayload['section_positioning'];

interface Props {
  positioning: Positioning;
  /** The tested ingredient, as the comparison names it. */
  label: string;
  /** Rows per list. */
  limit?: number;
  /** The reading page: natural actives only. The full view adds the drugs and stimuli. */
  compact?: boolean;
  /** The result's `status_url`: each reference then opens its card. */
  resultUrl?: string;
}

export const CLOSEST_ACTIVES_TITLE = 'Closest natural actives';
export const NO_SIMILAR_TEXT = 'No natural active has a significantly similar signature (q ≤ 0.05).';
export const NO_OPPOSITE_TEXT = 'No natural active has a significantly opposite signature (q ≤ 0.05).';

const OPPOSITE_COLOR = '#7C8CA3';

const CLASS_SHORT: Record<string, string> = {
  [CLASS_NATURAL]: 'natural active',
  [CLASS_STIMULUS]: 'biological stimulus',
  [CLASS_DRUG]: 'drug',
};

/** "PALMITIC ACID" → "Palmitic acid"; a name with lower case letters is kept as written. */
export function displayName(reference: string): string {
  if (reference !== reference.toUpperCase() || !/[A-Z]{5}/.test(reference)) return reference;
  const lower = reference.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** How strongly the resemblance stands out from chance, in words; the q value goes in the tooltip. */
export function strengthOf(q: number): string {
  if (q <= 1e-10) return 'Very strong';
  if (q <= 1e-4) return 'Strong';
  return 'Moderate';
}

/**
 * The module lists the significant references by q; the reader asks « which is closest », so
 * they are shown by |score| (the net share of query genes that agree), most similar first.
 */
export function byCloseness(items: PhytoReferenceRank[]): PhytoReferenceRank[] {
  return [...items].sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
}

function RankedList({
  title,
  hint,
  items,
  color,
  emptyText,
  verb,
  onOpen,
}: {
  title: string;
  hint: string;
  items: PhytoReferenceRank[];
  color: string;
  emptyText: string;
  verb: string;
  onOpen?: (reference: string) => void;
}) {
  const headingId = useId();
  const max = Math.max(...items.map((r) => Math.abs(r.score)), 0);
  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-4">
      <div>
        <h4 id={headingId} className="text-body-sm font-semibold text-primary">
          {title}
        </h4>
        <p className="text-caption text-muted">{hint}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-body-sm text-secondary">{emptyText}</p>
      ) : (
        <ol aria-labelledby={headingId} className="space-y-3">
          {items.map((r, i) => (
            <li key={`${r.reference}-${i}`} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-body-sm text-primary">
                  <span className="tabular-nums text-muted">{i + 1}.</span>{' '}
                  {onOpen ? (
                    <button
                      type="button"
                      onClick={() => onOpen(r.reference)}
                      className="font-medium text-accent-ink underline decoration-dotted underline-offset-2 hover:decoration-solid"
                    >
                      {displayName(r.reference)}
                    </button>
                  ) : (
                    <span className="font-medium">{displayName(r.reference)}</span>
                  )}
                </span>
                <span className="shrink-0 text-caption text-secondary" title={`q = ${formatQ(r.q)}`}>
                  {strengthOf(r.q)} evidence
                  <span className="sr-only"> (q = {formatQ(r.q)})</span>
                </span>
              </div>
              <div className="h-1.5 rounded-pill bg-surface-2" aria-hidden>
                <div
                  className="h-full rounded-pill"
                  style={{ width: `${max > 0 ? Math.max(6, (Math.abs(r.score) / max) * 100) : 0}%`, background: color }}
                />
              </div>
              <p className="text-caption text-muted">
                {r.n_genes_driving} genes {verb}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * The answer to « which actives are closest to what I tested? »: the OmicSkin natural actives
 * whose reference signature resembles the comparison's (or opposes it), most significant first.
 * Every number comes from the add-on's payload; the bar is the score relative to the list's best.
 */
export default function ClosestActives({ positioning, label, limit = 5, compact = false, resultUrl }: Props) {
  const titleId = useId();
  const [opened, setOpened] = useState<string | null>(null);
  const onOpen = resultUrl ? setOpened : undefined;
  const similar = byCloseness(positioning.top_natural_actives_mimic).slice(0, limit);
  const opposite = byCloseness(positioning.top_natural_actives_reverse).slice(0, compact ? Math.min(limit, 3) : limit);
  const others = positioning.top_mimics.filter((r) => r.class !== CLASS_NATURAL).slice(0, limit);

  return (
    <section aria-labelledby={titleId} className="space-y-4">
      <div className="space-y-1">
        <h3 id={titleId} className="text-title font-medium text-primary">
          {CLOSEST_ACTIVES_TITLE}
        </h3>
        <p className="text-body-sm text-secondary">
          Natural actives of the OmicSkin referential whose effect on cells looks most like{' '}
          <span className="font-medium text-primary">{label.replace(/_/g, ' ')}</span>, or works against it,
          closest first{resultUrl ? '; click one for its structure, known effects and plants' : ''}. Compared on {positioning.n_references.toLocaleString('en-US')} reference signatures; only natural actives documented in plants are listed — drugs and synthetic compounds take part in the comparison but are not shown.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <RankedList
          title="Similar effect"
          hint="Same genes up and down as in your comparison."
          items={similar}
          color={classColor(CLASS_NATURAL)}
          emptyText={NO_SIMILAR_TEXT}
          verb="move the same way"
          onOpen={onOpen}
        />
        <RankedList
          title="Opposite effect"
          hint="The genes your comparison raises, these actives lower, and vice versa."
          items={opposite}
          color={OPPOSITE_COLOR}
          emptyText={NO_OPPOSITE_TEXT}
          verb="move the opposite way"
          onOpen={onOpen}
        />
      </div>

      {!compact && others.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-body-sm font-semibold text-primary">Other close references</h4>
          <ul className="flex flex-wrap gap-2">
            {others.map((r, i) => (
              <li key={`${r.reference}-${i}`}>
                <button
                  type="button"
                  disabled={!onOpen}
                  onClick={() => onOpen?.(r.reference)}
                  className="inline-flex items-center gap-2 rounded-pill border border-line px-3 py-1 text-caption text-primary enabled:hover:bg-hover"
                  title={`q = ${formatQ(r.q)}`}
                >
                  <span className="h-2 w-2 rounded-pill" style={{ background: classColor(r.class) }} aria-hidden />
                  {displayName(r.reference)}
                  <span className="text-muted">{CLASS_SHORT[r.class] ?? r.class}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted">
            Drugs and biological stimuli are not cosmetic actives: they show which mechanisms the signature shares.
          </p>
        </div>
      )}
      <ActiveCard
        resultUrl={resultUrl}
        reference={opened}
        title={opened ? displayName(opened) : ''}
        onClose={() => setOpened(null)}
      />
    </section>
  );
}
