'use client';

/**
 * Les paramètres d'une analyse, et de quoi la relancer avec d'autres.
 *
 * Sortis d'`AnalysisResultsHub` (`AnalysisParams`), avec les mêmes neuf lignes, les mêmes valeurs
 * par défaut et le même lien « Re-run », qui mène désormais droit à la nouvelle analyse (`/new`,
 * l'étude pré-choisie, l'analyse d'origine dans `?rerun=`) : la page d'analyse redirige vers
 * l'étude, et c'est le volet « Method and quality » qui les montre désormais, un bloc par analyse.
 */

import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { formatMinReps } from '@/utils/formatters';
import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';
import type { SelfServiceAnalysis } from '@/types';

export default function AnalysisParameters({ analysis }: { analysis: SelfServiceAnalysis }) {
  // Une analyse ancienne peut n'avoir rien enregistré : chaque ligne a son défaut.
  const params: Partial<SelfServiceAnalysis['params']> = analysis.params ?? {};

  const rows: { label: string; value: string }[] = [
    { label: 'DEA method', value: String(params.de_method ?? 'all') },
    { label: 'Design formula', value: String(params.design ?? 'auto') },
    { label: 'FDR threshold', value: String(params.fdr ?? 0.05) },
    {
      label: 'Fold-change',
      value: `${(2 ** Number(params.min_log2fc ?? Math.log2(1.5))).toFixed(2)}×`,
    },
    { label: 'Min reads / sample', value: Number(params.min_reads ?? 100000).toLocaleString() },
    { label: 'Min genes / sample', value: Number(params.min_genes ?? 500).toLocaleString() },
    { label: 'Min count / gene', value: String(params.min_count ?? 10) },
    { label: 'Samples ≥ min count', value: formatMinReps(params.min_reps) },
    { label: 'Threads', value: String(params.threads ?? 1) },
  ];

  return (
    <div className="space-y-3">
      <dl className="overflow-hidden rounded-control border border-line">
        {rows.map(({ label, value }) => (
          <div
            key={label}
            className="flex items-center justify-between gap-4 px-3 py-2 odd:bg-surface even:bg-raised"
          >
            <dt className="text-caption text-muted">{label}</dt>
            <dd className="font-mono text-caption font-semibold text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <Link
        href={newAnalysisHref(analysis.project_id, analysis.id)}
        className={buttonClasses({ variant: 'outline', size: 'sm' })}
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Re-run with new parameters
      </Link>
    </div>
  );
}
