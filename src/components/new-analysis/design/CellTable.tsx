'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { DesignCheck } from '@/types';

interface CellTableProps {
  check: DesignCheck;
  /**
   * At least one studied factor is set. Before that, a levels-only check answers with a partial
   * formula and `residual_df: 0`, which say nothing about the design: show neither, nor the cells.
   */
  hasStudied: boolean;
  /** No column has a role yet: "no studied factor" is then the starting point, not a fault. */
  untouched: boolean;
}

/**
 * The server's reading of the design: the model, the cells with their sample count, and the
 * problems it found (blocking in the error style, warnings muted). Problem messages are shown as
 * the server wrote them.
 */
export default function CellTable({ check, hasStudied, untouched }: CellTableProps) {
  const problems = check.problems.filter((p) => !(untouched && p.code === 'no_studied_factor'));

  return (
    <div className="space-y-3">
      {hasStudied && (
        <p className="text-caption text-secondary">
          <span>Model: {check.formula}</span>
          {check.residual_df !== null && <span> · {check.residual_df} residual df</span>}
        </p>
      )}

      {hasStudied && check.cells.length > 0 && (
        <div className="max-h-48 overflow-auto rounded-control border border-line">
          <table className="w-full text-body-sm">
            <caption className="sr-only">Samples in each cell of the design</caption>
            <thead>
              <tr className="text-left text-micro font-medium uppercase tracking-wide text-muted">
                <th scope="col" className="px-3 py-1.5">Cell</th>
                <th scope="col" className="px-3 py-1.5 text-right">Samples</th>
              </tr>
            </thead>
            <tbody>
              {check.cells.map((cell) => (
                <tr key={cell.id} className="border-t border-line">
                  <td className="px-3 py-1.5 text-primary">{cell.label}</td>
                  <td
                    className={cn(
                      'px-3 py-1.5 text-right tabular-nums',
                      cell.n < 2 ? 'text-warning-ink' : 'text-secondary',
                    )}
                  >
                    {cell.n}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* A live region is announced when its content changes, not when it appears: it stays. */}
      <div role="status" aria-live="polite" className="empty:hidden">
        {problems.length > 0 && (
          <ul className="space-y-2">
            {problems.map((problem, i) => (
              <li
                key={`${problem.code}-${i}`}
                data-blocking={problem.blocking ? 'true' : 'false'}
                className={
                  problem.blocking
                    ? 'flex items-start gap-2 rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-body-sm text-danger-ink'
                    : 'text-caption text-muted'
                }
              >
                {problem.blocking && <AlertCircle className="mt-1 h-4 w-4 shrink-0" />}
                <span>{problem.msg}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
