'use client';

/**
 * The multi-factor design builder of the new-analysis page.
 *
 * The user gives each sample-sheet column a role (studied, adjust for, pairing), generates the
 * contrasts to run, and sees the server's reading of the design as it changes
 * (`useDesignCheck`). The parent only hears of a design that is worth launching: `onChange(spec)`
 * when the server accepts it and it holds at least one contrast, `onChange(null)` otherwise
 * (nothing checked yet, a blocking problem, a failed check).
 *
 * Levels come from the check's `columns` and nowhere else, so "06" stays "06". They are shown in
 * natural order ("T6" before "T24") but sent as they are.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Clock, Plus, Wand2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useDesignCheck } from '@/hooks/useDesignCheck';
import type { DesignCheck, DesignContrast, DesignRole, DesignSpec } from '@/types';
import CellTable from './CellTable';
import ContrastList from './ContrastList';
import {
  MAX_CONTRASTS,
  addContrasts,
  canAdjustOnly,
  eachVsReferenceWithin,
  emptySpec,
  inDisplayOrder,
  manualContrast,
  needsOneFactorBuilder,
  newContrastCount,
  renameContrast,
  setCovariateType,
  setReference,
  setRole,
} from './designSpec';

interface DesignBuilderProps {
  projectId: string;
  /** The counts matrix dataset. */
  matrixDatasetId: string | null;
  /** The sample-sheet dataset. */
  samplesDatasetId: string | null;
  /** A spec the server accepts and that holds a contrast, or `null`. */
  onChange: (spec: DesignSpec | null) => void;
  /** A check is due or on its way (`true`), or settled (`false`): `onChange(null)` then means "wait". */
  onCheckingChange?: (checking: boolean) => void;
  /** Switches the page to the one-factor builder, offered when a single factor needs no design. */
  onUseBuilder?: () => void;
}

type Column = DesignCheck['columns'][number];

const IGNORE = 'ignore';
/** Value of the "within each level of" select for "no second factor". */
const NO_WITHIN = '__none__';
const PREVIEW_LEVELS = 6;

const ROLE_OPTIONS: Array<{ value: DesignRole | typeof IGNORE; label: string }> = [
  { value: IGNORE, label: 'Ignore' },
  { value: 'studied', label: 'Studied' },
  { value: 'covariate', label: 'Adjust for' },
  { value: 'pairing', label: 'Pairing' },
];

// The native select of the study picker (the new-analysis page's own control), without its width.
const SELECT_CLASS =
  'block h-9 rounded-control border border-line bg-surface px-3 text-body-sm text-primary focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60';

// The dashed "add" button of the comparison builder.
const ADD_BUTTON_CLASS =
  'inline-flex items-center gap-2 rounded-sm border border-dashed border-strong px-3 py-1.5 text-caption font-medium text-secondary hover:border-accent-ring hover:text-accent-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-strong disabled:hover:text-secondary';

function sameColumns(a: Column[], b: Column[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export default function DesignBuilder({
  projectId,
  matrixDatasetId,
  samplesDatasetId,
  onChange,
  onCheckingChange,
  onUseBuilder,
}: DesignBuilderProps) {
  const [spec, setSpec] = useState<DesignSpec>(emptySpec);
  // The sheet's columns as the last check described them. They do not depend on the spec, so they
  // stay on screen while a new check is on its way and `check` itself is `undefined`.
  const [columns, setColumns] = useState<Column[]>([]);
  const [genX, setGenX] = useState<string | undefined>(undefined);
  const [genY, setGenY] = useState<string | undefined>(undefined);
  const [manualTest, setManualTest] = useState<Record<string, string>>({});
  const [manualRef, setManualRef] = useState<Record<string, string>>({});
  const [capped, setCapped] = useState(false);

  // Another sheet: what was built for the last one means nothing here.
  const datasetKey = [projectId, matrixDatasetId, samplesDatasetId].join('|');
  const [seenKey, setSeenKey] = useState(datasetKey);
  if (seenKey !== datasetKey) {
    setSeenKey(datasetKey);
    setSpec(emptySpec());
    setColumns([]);
    setGenX(undefined);
    setGenY(undefined);
    setManualTest({});
    setManualRef({});
    setCapped(false);
  }

  const result = useDesignCheck({ projectId, matrixDatasetId, samplesDatasetId, spec });
  const { isChecking, error, refetch } = result;
  // An error wins over a check: nothing of the design is read as current while it stands.
  const check = error ? undefined : result.check;

  if (check && check.columns !== columns && !sameColumns(check.columns, columns)) {
    setColumns(check.columns);
  }

  // Report to the parent. Keyed on `reported`, which only changes when the design (or its
  // validity) does; the callback is read through a ref so an inline one cannot restart the effect.
  const reported = check?.ok === true && spec.contrasts.length > 0 ? spec : null;
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    onChangeRef.current(reported);
  }, [reported]);

  // Same for "a check is on its way": while it is, `reported` is `null` for want of an answer, not
  // for want of a design, and the page words its message accordingly.
  const onCheckingRef = useRef(onCheckingChange);
  useEffect(() => {
    onCheckingRef.current = onCheckingChange;
  });
  useEffect(() => {
    onCheckingRef.current?.(isChecking);
  }, [isChecking]);

  const ids = useId();

  const shownLevels = useMemo(
    () =>
      Object.fromEntries(columns.map((c) => [c.column, inDisplayOrder(c.levels)])) as Record<
        string,
        string[]
      >,
    [columns],
  );

  const studied = spec.factors.filter((f) => f.role === 'studied');
  const studiedColumns = studied.map((f) => f.column);
  const roleOf = (column: string): DesignRole | typeof IGNORE =>
    spec.factors.find((f) => f.column === column)?.role ?? IGNORE;

  // ── Edits ───────────────────────────────────────────────────────────────────
  const changeRole = (column: Column, value: string) => {
    const role = value === IGNORE ? null : (value as DesignRole);
    // The contrasts that no longer fit the studied factors are dropped: what the cap notice said
    // of the old list is not true of this one.
    setCapped(false);
    setSpec((s) => setRole(s, column.column, role, column.levels));
  };

  const addList = (list: DesignContrast[]) => {
    const wanted = newContrastCount(spec, list);
    const next = addContrasts(spec, list);
    setCapped(wanted > next.contrasts.length - spec.contrasts.length);
    setSpec(next);
  };

  const removeContrast = (index: number) => {
    setCapped(false);
    setSpec((s) => ({ ...s, contrasts: s.contrasts.filter((_, i) => i !== index) }));
  };

  // ── Generators ──────────────────────────────────────────────────────────────
  const oneFactorOnly = needsOneFactorBuilder(spec);
  const adjustOnly = canAdjustOnly(spec);
  const adjustedFor = spec.factors.filter((f) => f.role !== 'studied').map((f) => f.column);

  // "Each level of X vs its reference, within each level of Y": what the user picked, or the first
  // studied factor and the next one (the factorial case is what this mode is for).
  const x = genX !== undefined && studiedColumns.includes(genX) ? genX : studiedColumns[0];
  const withinChoices = studiedColumns.filter((c) => c !== x);
  // The reference of the compared factor, which the generator names: it decides which way each
  // contrast reads, and the sheet's first appearance is not always the baseline.
  const xReference = studied.find((f) => f.column === x)?.reference;
  const y: string | null =
    genY === NO_WITHIN
      ? null
      : genY !== undefined && withinChoices.includes(genY)
        ? genY
        : (withinChoices[0] ?? null);

  // "Add a contrast…": a test cell and a reference cell, one level per studied factor. The
  // reference side starts at each factor's reference and the test side one level away on the first
  // factor only, so the default reads as a single difference.
  const referenceCell: Record<string, string> = {};
  const testCell: Record<string, string> = {};
  studied.forEach((factor, i) => {
    const options = shownLevels[factor.column] ?? [];
    const pickedRef = manualRef[factor.column];
    const ref =
      pickedRef !== undefined && options.includes(pickedRef)
        ? pickedRef
        : (factor.reference ?? options[0] ?? '');
    referenceCell[factor.column] = ref;
    const pickedTest = manualTest[factor.column];
    testCell[factor.column] =
      pickedTest !== undefined && options.includes(pickedTest)
        ? pickedTest
        : i === 0
          ? (options.find((level) => level !== ref) ?? ref)
          : ref;
  });
  const manualDiffers = studiedColumns.some((c) => testCell[c] !== referenceCell[c]);

  // ── What to show before the builder is usable ───────────────────────────────
  if (!matrixDatasetId || !samplesDatasetId) {
    return (
      <div className="rounded-control bg-surface-2 px-4 py-6 text-center text-body-sm text-secondary">
        Upload and process the counts matrix and the sample sheet first. Their columns will appear
        here.
      </div>
    );
  }

  const errorBox = error && (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger-soft px-4 py-3 text-body-sm text-danger-ink"
    >
      <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p>{error}</p>
        <button
          type="button"
          onClick={refetch}
          disabled={isChecking}
          className="mt-2 inline-flex items-center rounded-sm border border-strong bg-surface px-3 py-1 text-caption font-medium text-secondary hover:border-accent-ring hover:text-accent-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          Try again
        </button>
      </div>
    </div>
  );

  if (columns.length === 0) {
    if (error) return errorBox;
    return (
      <div className="flex items-center gap-2 rounded-control bg-surface px-4 py-6 text-body-sm text-secondary">
        {isChecking ? (
          <>
            <Clock className="h-4 w-4 animate-spin text-accent-ink" />
            Reading the sample sheet…
          </>
        ) : (
          'The design check is not available yet.'
        )}
      </div>
    );
  }

  const showEstimability = !!check && !check.problems.some((p) => p.code === 'too_many_contrasts');

  return (
    <div className="space-y-6 rounded-card bg-surface p-4">
      <div className="flex items-center gap-2">
        <Wand2 className="h-4 w-4 text-accent-ink" />
        <h3 className="text-body-sm font-semibold text-primary">Design your comparisons</h3>
      </div>

      {errorBox}

      {/* ── Roles ───────────────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-caption text-secondary">
          Give each column a role. <span className="font-medium">Studied</span> columns are the
          factors you compare, <span className="font-medium">Adjust for</span> columns are corrected
          for, and <span className="font-medium">Pairing</span> marks the same subject measured
          several times.
        </p>

        <div className="hidden grid-cols-[minmax(0,1.1fr)_9rem_minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-2 px-1 text-micro font-medium uppercase tracking-wide text-muted sm:grid">
          <span>Column</span>
          <span>Role</span>
          <span>Reference or type</span>
          <span>Levels</span>
        </div>

        <ul className="space-y-2">
          {columns.map((column) => {
            const role = roleOf(column.column);
            const factor = spec.factors.find((f) => f.column === column.column);
            const display = shownLevels[column.column] ?? [];
            const hidden = display.length - PREVIEW_LEVELS;
            return (
              <li
                key={column.column}
                className="grid grid-cols-1 items-center gap-2 rounded-sm bg-surface-2/60 p-2 sm:grid-cols-[minmax(0,1.1fr)_9rem_minmax(0,1fr)_minmax(0,1.4fr)] sm:bg-transparent sm:p-0"
              >
                <span className="truncate text-body-sm font-medium text-primary" title={column.column}>
                  {column.column}
                </span>

                <select
                  aria-label={`Role of ${column.column}`}
                  value={role}
                  onChange={(e) => changeRole(column, e.target.value)}
                  className={cn(SELECT_CLASS, 'w-full')}
                >
                  {ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                <div>
                  {role === 'studied' && (
                    <select
                      aria-label={`Reference of ${column.column}`}
                      value={factor?.reference ?? ''}
                      onChange={(e) => setSpec((s) => setReference(s, column.column, e.target.value))}
                      className={cn(SELECT_CLASS, 'w-full')}
                    >
                      {display.map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                    </select>
                  )}
                  {role === 'covariate' && (
                    <select
                      aria-label={`Type of ${column.column}`}
                      value={factor?.type ?? 'categorical'}
                      onChange={(e) =>
                        setSpec((s) =>
                          setCovariateType(s, column.column, e.target.value as 'categorical' | 'numeric'),
                        )
                      }
                      className={cn(SELECT_CLASS, 'w-full')}
                    >
                      <option value="categorical">Categorical</option>
                      <option value="numeric" disabled={!column.numeric}>
                        Numeric
                      </option>
                    </select>
                  )}
                </div>

                <p className="min-w-0 text-caption text-muted">
                  <span>{display.slice(0, PREVIEW_LEVELS).join(', ')}</span>
                  {hidden > 0 && <span> +{hidden} more</span>}
                </p>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Contrasts ───────────────────────────────────────────────────────── */}
      {oneFactorOnly && (
        <div className="flex items-start gap-2 rounded-control border border-warning/30 bg-warning-soft px-4 py-3 text-body-sm text-warning-ink">
          <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p>Use the one-factor builder for a single factor with no adjustment.</p>
            {onUseBuilder && (
              <button
                type="button"
                onClick={onUseBuilder}
                className="mt-2 inline-flex items-center rounded-sm border border-strong bg-surface px-3 py-1 text-caption font-medium text-secondary hover:border-accent-ring hover:text-accent-ink"
              >
                Use Build instead
              </button>
            )}
          </div>
        </div>
      )}

      {studied.length > 0 && !oneFactorOnly && (
        <div className="space-y-3">
          <h4 className="text-caption font-semibold uppercase tracking-wide text-muted">
            Contrasts to test
          </h4>

          {adjustOnly && x ? (
            <div className="flex flex-wrap items-center gap-2 text-body-sm text-secondary">
              <span>
                Each level of <span className="font-medium text-primary">{x}</span> vs its reference,{' '}
                {xReference}, adjusted for {adjustedFor.join(', ')}
              </span>
              <button
                type="button"
                className={ADD_BUTTON_CLASS}
                onClick={() => addList(eachVsReferenceWithin(spec, shownLevels, x, null))}
              >
                <Plus className="h-3.5 w-3.5" />
                Add these contrasts
              </button>
            </div>
          ) : (
            x && (
              <div className="flex flex-wrap items-center gap-2 text-body-sm text-secondary">
                <label htmlFor={`${ids}-x`}>Each level of</label>
                <select
                  id={`${ids}-x`}
                  value={x}
                  onChange={(e) => setGenX(e.target.value)}
                  className={cn(SELECT_CLASS, 'w-auto min-w-[8rem]')}
                >
                  {studiedColumns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <span>vs its reference, {xReference},</span>
                <label htmlFor={`${ids}-y`}>within each level of</label>
                <select
                  id={`${ids}-y`}
                  value={y ?? NO_WITHIN}
                  onChange={(e) => setGenY(e.target.value)}
                  className={cn(SELECT_CLASS, 'w-auto min-w-[8rem]')}
                >
                  <option value={NO_WITHIN}>— (other factors held at their reference)</option>
                  {withinChoices.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={ADD_BUTTON_CLASS}
                  onClick={() => addList(eachVsReferenceWithin(spec, shownLevels, x, y))}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add these contrasts
                </button>
              </div>
            )
          )}

          <div className="space-y-2">
            <p className="text-caption font-medium text-secondary">Add a contrast…</p>
            {studied.map((factor) => (
              <div
                key={factor.column}
                className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2"
              >
                <span className="truncate text-body-sm text-secondary" title={factor.column}>
                  {factor.column}
                </span>
                <select
                  aria-label={`Test level of ${factor.column}`}
                  value={testCell[factor.column]}
                  onChange={(e) => setManualTest((t) => ({ ...t, [factor.column]: e.target.value }))}
                  className={cn(SELECT_CLASS, 'w-full')}
                >
                  {(shownLevels[factor.column] ?? []).map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
                <span className="text-caption text-muted">vs</span>
                <select
                  aria-label={`Reference level of ${factor.column}`}
                  value={referenceCell[factor.column]}
                  onChange={(e) => setManualRef((r) => ({ ...r, [factor.column]: e.target.value }))}
                  className={cn(SELECT_CLASS, 'w-full')}
                >
                  {(shownLevels[factor.column] ?? []).map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <button
              type="button"
              className={ADD_BUTTON_CLASS}
              disabled={!manualDiffers}
              onClick={() => addList([manualContrast(testCell, referenceCell)])}
            >
              <Plus className="h-3.5 w-3.5" />
              Add this contrast
            </button>
          </div>
        </div>
      )}

      {!oneFactorOnly && (
        <div className="space-y-2">
          <h4 className="text-caption font-semibold uppercase tracking-wide text-muted">
            Contrasts ({spec.contrasts.length})
          </h4>
          <ContrastList
            contrasts={spec.contrasts}
            info={check?.contrasts}
            showEstimability={showEstimability}
            onRename={(index, typed) => setSpec((s) => renameContrast(s, index, typed))}
            onRemove={removeContrast}
          />
          {capped && (
            <p className="text-caption text-muted">
              Only the first {MAX_CONTRASTS} contrasts were kept.
            </p>
          )}
        </div>
      )}

      {/* ── What the server makes of it ─────────────────────────────────────── */}
      {/* A live region is announced when its content changes, not when it appears: it stays. */}
      <div role="status" aria-live="polite" className="empty:hidden">
        {!check && !error && isChecking && (
          <div className="flex items-center gap-2 text-caption text-secondary">
            <Clock className="h-4 w-4 animate-spin text-accent-ink" />
            Checking the design…
          </div>
        )}
      </div>
      {check ? (
        <CellTable check={check} hasStudied={studied.length > 0} untouched={spec.factors.length === 0} />
      ) : (
        !error &&
        !isChecking && <p className="text-caption text-muted">The design check is not available yet.</p>
      )}
    </div>
  );
}
