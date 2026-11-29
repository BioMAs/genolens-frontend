'use client';

/**
 * Le choix de l'étude, en tête du premier bloc : une étude existante, ou « New study… » et son nom.
 *
 * Sans étude existante (ni pré-choisie), seul le nom s'affiche. Une étude pré-choisie que la liste
 * ne contient pas (au-delà des cent dernières, ou partagée) reste proposée, sous son nom.
 *
 * Le choix se fige dès qu'un fichier est parti : les fichiers appartiennent à l'étude qui les a
 * reçus, et en changer les laisserait derrière.
 */

import { useId, type Ref } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowUpCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import type { Project } from '@/types';
import type { StudyChoice, StudyProblem } from './useStudyChoice';

const NEW_STUDY = '__new__';

interface StudyPickerProps {
  choice: StudyChoice;
  onChange: (choice: StudyChoice) => void;
  /** Les études de l'utilisateur, les plus récentes d'abord. */
  studies: Project[];
  /** L'étude choisie, quand la liste ne la contient pas. */
  selected: Pick<Project, 'id' | 'name'> | undefined;
  problem: StudyProblem | null;
  locked: boolean;
  nameInputRef: Ref<HTMLInputElement>;
}

export default function StudyPicker({
  choice,
  onChange,
  studies,
  selected,
  problem,
  locked,
  nameInputRef,
}: StudyPickerProps) {
  const selectId = useId();
  const nameId = useId();
  const problemId = useId();

  const options = [...studies];
  if (choice.kind === 'existing' && !options.some((s) => s.id === choice.id)) {
    options.unshift({ id: choice.id, name: selected?.name ?? 'This study' } as Project);
  }
  const showSelect = options.length > 0;

  return (
    <div className="space-y-3">
      {showSelect && (
        <div className="max-w-md">
          <label htmlFor={selectId} className="mb-1 block text-body-sm font-medium text-primary">
            Study
          </label>
          <select
            id={selectId}
            value={choice.kind === 'existing' ? choice.id : NEW_STUDY}
            disabled={locked}
            onChange={(e) =>
              onChange(
                e.target.value === NEW_STUDY
                  ? { kind: 'new', name: '' }
                  : { kind: 'existing', id: e.target.value }
              )
            }
            className="block h-9 w-full rounded-control border border-line bg-surface px-3 text-body-sm text-primary focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
          >
            {options.map((study) => (
              <option key={study.id} value={study.id}>
                {study.name}
              </option>
            ))}
            <option value={NEW_STUDY}>New study…</option>
          </select>
        </div>
      )}

      {choice.kind === 'new' && (
        <div className="max-w-md">
          <label htmlFor={nameId} className="mb-1 block text-body-sm font-medium text-primary">
            New study name
          </label>
          <Input
            id={nameId}
            ref={nameInputRef}
            value={choice.name}
            disabled={locked}
            onChange={(e) => onChange({ kind: 'new', name: e.target.value })}
            placeholder="e.g. Liver regeneration time course"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? problemId : undefined}
          />
          <p className="mt-1 text-caption text-muted">Created when your first file goes up.</p>
        </div>
      )}

      {problem && (
        <div
          id={problemId}
          role="alert"
          className={cn(
            'flex max-w-md items-start gap-2 rounded-control border px-3 py-2 text-body-sm',
            problem.limitReached
              ? 'border-warning/30 bg-warning-soft text-warning-ink'
              : 'border-danger/30 bg-danger-soft text-danger-ink'
          )}
        >
          <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden />
          <div className="space-y-2">
            <p>{problem.message}</p>
            {problem.limitReached && (
              <Link
                href="/pricing"
                className="inline-flex items-center gap-2 rounded-sm bg-accent px-3 py-1.5 text-caption font-semibold text-on-accent hover:bg-accent-hover"
              >
                <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden />
                Upgrade Plan
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
