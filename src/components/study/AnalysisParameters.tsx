'use client';

/**
 * Les paramètres d'une analyse, et de quoi la relancer avec d'autres.
 *
 * Sortis d'`AnalysisResultsHub` (`AnalysisParams`), avec les mêmes neuf lignes, les mêmes valeurs
 * par défaut et le même lien « Re-run », qui mène désormais droit à la nouvelle analyse (`/new`,
 * l'étude pré-choisie, l'analyse d'origine dans `?rerun=`) : la page d'analyse redirige vers
 * l'étude, et c'est le volet « Method and quality » qui les montre désormais, un bloc par analyse.
 *
 * Une analyse à plusieurs facteurs (`params.design_spec`) ajoute un bloc « Design » : ses facteurs
 * et leur rôle, le modèle ajusté (la formule et les degrés de liberté résiduels que ses jeux DEG ont
 * enregistrés, sinon la formule du plan), le nombre de contrastes, ceux qui n'ont pas été calculés.
 */

import { useId } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button';
import { formatMinReps } from '@/utils/formatters';
import { modelOf } from '@/lib/contrastMeta';
import { newAnalysisHref } from '@/lib/navigation/newAnalysisRoute';
import type { Dataset, DesignFactor, SelfServiceAnalysis } from '@/types';

/**
 * Le rôle d'un facteur du plan : « Studied (ref: ctrl) », « Adjusted », « Adjusted (numeric) » ou
 * « Pairing ».
 */
function roleText({ role, reference, type }: DesignFactor): string {
  if (role === 'studied') return reference ? `Studied (ref: ${reference})` : 'Studied';
  if (role === 'pairing') return 'Pairing';
  return type === 'numeric' ? 'Adjusted (numeric)' : 'Adjusted';
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * Le plan d'une analyse à plusieurs facteurs : chaque facteur et son rôle, le modèle, le nombre de
 * contrastes, et ceux que le pipeline n'a pas calculés avec la raison que le serveur en donne
 * (discrets : ce sont des absents, pas des résultats). La raison nomme déjà le contraste.
 */
function DesignBlock({
  analysis,
  degDatasets,
}: {
  analysis: SelfServiceAnalysis;
  degDatasets: Dataset[] | undefined;
}) {
  const headingId = useId();
  const skippedId = useId();
  const spec = analysis.params?.design_spec;
  const skipped = analysis.intermediate_dataset_ids?.skipped_contrasts ?? [];
  if (!spec) return null;
  const model = modelOf(spec, degDatasets);

  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h5 id={headingId} className="text-caption font-semibold uppercase tracking-[0.06em] text-muted">
        Design
      </h5>
      <ul className="overflow-hidden rounded-control border border-line">
        {spec.factors.map((factor) => (
          <li
            key={factor.column}
            className="px-3 py-2 text-caption font-semibold text-primary odd:bg-surface even:bg-raised"
          >
            {`${factor.column} — ${roleText(factor)}`}
          </li>
        ))}
      </ul>
      {model && (
        <p className="text-caption text-muted">
          {`Model: ${model.formula}`}
          {model.residualDf !== null && ` · ${model.residualDf} residual df`}
        </p>
      )}
      <p className="text-caption text-muted">
        {plural(spec.contrasts.length, 'contrast')}
        {skipped.length > 0 && `, ${skipped.length} not run`}
      </p>
      {skipped.length > 0 && (
        <div className="space-y-1 text-caption text-muted">
          <p id={skippedId}>Skipped contrasts</p>
          <ul aria-labelledby={skippedId} className="space-y-1">
            {skipped.map((contrast) => (
              <li key={contrast.name}>{contrast.skip_message || contrast.label || contrast.name}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function AnalysisParameters({
  analysis,
  degDatasets,
}: {
  analysis: SelfServiceAnalysis;
  /** Les jeux DEG de l'analyse : ils disent le modèle qu'elle a ajusté. */
  degDatasets?: Dataset[];
}) {
  // Une analyse ancienne peut n'avoir rien enregistré : chaque ligne a son défaut.
  const params: Partial<SelfServiceAnalysis['params']> = analysis.params ?? {};
  // Un plan à plusieurs facteurs a son propre bloc : la ligne « Design formula » n'y dirait que le
  // `auto` brut, jamais la formule.
  const hasDesign = Boolean(params.design_spec);

  const rows: { label: string; value: string }[] = [
    { label: 'DEA method', value: String(params.de_method ?? 'all') },
    ...(hasDesign ? [] : [{ label: 'Design formula', value: String(params.design ?? 'auto') }]),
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
      {hasDesign && <DesignBlock analysis={analysis} degDatasets={degDatasets} />}
      <Link
        href={newAnalysisHref(analysis.project_id, analysis.id)}
        className={buttonClasses({ variant: 'outline', size: 'sm' })}
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Re-run with new parameters
      </Link>
    </div>
  );
}
