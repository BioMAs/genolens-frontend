'use client';

import { useId, useState } from 'react';
import { CheckCircle2, Loader2, Plus, X } from 'lucide-react';
import type { PhytoContrast } from '@/types/phyto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/utils/plan';
import { formatDate } from './phytoFormat';

interface Props {
  contrast: PhytoContrast;
  canDecide: boolean;
  /** A delivered contrast: its organisms are validated by a person before the dossier leaves. */
  validationRequired?: boolean;
  /** Recomputation possible (referential installed, nothing running). */
  canRecompute: boolean;
  onRecompute: (organisms: string[]) => void;
  recomputing: boolean;
  onValidate: () => void;
  validating: boolean;
  validateError: unknown;
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The organisms read from the INCI: edited here, then recomputed and, by a decider, validated. */
export default function OrganismsField({
  contrast,
  canDecide,
  validationRequired = true,
  canRecompute,
  onRecompute,
  recomputing,
  onValidate,
  validating,
  validateError,
}: Props) {
  const [organisms, setOrganisms] = useState<string[]>(contrast.organisms);
  const [draft, setDraft] = useState('');
  const inputId = useId();
  const hintId = useId();

  const add = () => {
    const value = draft.trim();
    if (!value) return;
    if (!organisms.some((o) => o.toLowerCase() === value.toLowerCase())) setOrganisms([...organisms, value]);
    setDraft('');
  };
  const changed = !sameList(organisms, contrast.organisms);

  return (
    <section aria-label="INCI organisms" className="space-y-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-body-sm font-semibold text-primary">INCI organisms</h4>
        {!validationRequired ? null : contrast.organisms_validated ? (
          <Badge variant="success">
            <CheckCircle2 className="h-3 w-3" aria-hidden />
            Validated{contrast.organisms_validated_at ? ` on ${formatDate(contrast.organisms_validated_at)}` : ''}
          </Badge>
        ) : (
          <Badge variant="warning">To be validated</Badge>
        )}
      </div>

      <div id={hintId} className="space-y-1 text-caption text-secondary">
        {contrast.inci && (
          <p>
            <span className="text-muted">INCI: </span>
            {contrast.inci}
          </p>
        )}
        {contrast.organisms_proposed_from_inci.length > 0 && (
          <p>
            <span className="text-muted">Proposed from the INCI: </span>
            <span className="italic">{contrast.organisms_proposed_from_inci.join(', ')}</span>
          </p>
        )}
      </div>

      <ul className="flex flex-wrap gap-2" aria-label="Organisms used">
        {organisms.map((o) => (
          <li
            key={o}
            className="inline-flex items-center gap-1 rounded-pill border border-line bg-surface-2 py-0.5 pl-2.5 pr-1 text-caption italic text-primary"
          >
            {o}
            <button
              type="button"
              onClick={() => setOrganisms(organisms.filter((x) => x !== o))}
              aria-label={`Remove ${o}`}
              className="rounded-pill p-0.5 not-italic text-muted hover:bg-hover hover:text-primary"
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </li>
        ))}
        {!organisms.length && <li className="text-caption text-muted">No organism.</li>}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          Add an organism
        </label>
        <input
          id={inputId}
          value={draft}
          aria-describedby={hintId}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Genus species"
          className="h-9 min-w-[14rem] rounded-control border border-line bg-surface px-2 text-body-sm text-primary"
        />
        <Button type="button" size="sm" variant="outline" onClick={add} disabled={!draft.trim()}>
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Add
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => onRecompute(organisms)}
          disabled={!canRecompute || recomputing || !organisms.length}
        >
          {recomputing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
          Recompute
        </Button>
        {changed && <span className="text-caption text-muted">Edited: recompute to apply.</span>}
        {validationRequired && canDecide && !contrast.organisms_validated && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onValidate}
            disabled={validating || changed}
            title={changed ? 'Recompute with these organisms before validating them' : undefined}
          >
            {validating && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
            Validate organisms
          </Button>
        )}
      </div>
      {validateError ? (
        <p role="alert" className="text-caption text-danger">
          {apiErrorMessage(validateError) ?? 'The organisms could not be validated.'}
        </p>
      ) : null}
    </section>
  );
}
