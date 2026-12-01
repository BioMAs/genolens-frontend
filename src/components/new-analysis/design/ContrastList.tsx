'use client';

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import type { DesignCheck, DesignContrast } from '@/types';

interface ContrastListProps {
  contrasts: DesignContrast[];
  /** The server's reading of these contrasts, found by name. `undefined` until the check is back. */
  info: DesignCheck['contrasts'] | undefined;
  /**
   * False when the server did not judge the contrasts (it flags them all past 50): a "Not
   * estimable" badge would then say something nobody checked.
   */
  showEstimability: boolean;
  /** `typed` is what the user left in the field; the parent cleans it. */
  onRename: (index: number, typed: string) => void;
  onRemove: (index: number) => void;
}

/** One contrast per row: an editable name, the server's label for it, a badge, a remove button. */
export default function ContrastList({
  contrasts,
  info,
  showEstimability,
  onRename,
  onRemove,
}: ContrastListProps) {
  if (contrasts.length === 0) {
    return (
      <p className="rounded-control bg-surface-2 px-4 py-3 text-body-sm text-secondary">
        No contrast yet. Generate some above, or add one by hand.
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {contrasts.map((contrast, index) => (
        <ContrastRow
          // The name can change under the user's fingers (renaming); the position cannot.
          key={index}
          contrast={contrast}
          position={index + 1}
          reading={info?.find((c) => c.name === contrast.name)}
          showEstimability={showEstimability}
          onRename={(typed) => onRename(index, typed)}
          onRemove={() => onRemove(index)}
        />
      ))}
    </ul>
  );
}

function ContrastRow({
  contrast,
  position,
  reading,
  showEstimability,
  onRename,
  onRemove,
}: {
  contrast: DesignContrast;
  /** 1-based place in the list: the name fields would otherwise all read the same. */
  position: number;
  reading: DesignCheck['contrasts'][number] | undefined;
  showEstimability: boolean;
  onRename: (typed: string) => void;
  onRemove: () => void;
}) {
  // What the user is typing; `null` when the field is at rest and shows the contrast's own name.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null) onRename(draft);
    setDraft(null);
  };

  return (
    <li className="grid grid-cols-1 items-center gap-2 rounded-sm bg-surface-2/60 p-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:bg-transparent sm:p-0">
      <Input
        aria-label={`Name of contrast ${position}`}
        value={draft ?? contrast.name}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // Enter names the contrast; it must never submit a form the builder sits in (a launch).
          // Not while an IME is composing: Enter then confirms the candidate.
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          commit();
        }}
      />

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {reading && <span className="truncate text-caption text-secondary">{reading.label}</span>}
        {reading && showEstimability && !reading.estimable && (
          <span className="shrink-0 rounded-pill bg-danger-soft px-2 py-0.5 text-micro font-medium text-danger-ink">
            Not estimable
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={onRemove}
        className="justify-self-end rounded-sm p-2 text-muted hover:bg-danger-soft hover:text-danger-ink-hover"
        aria-label={`Remove contrast ${contrast.name}`}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}
