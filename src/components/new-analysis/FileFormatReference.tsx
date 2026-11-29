/**
 * La référence des formats de fichier, repliée : les colonnes que le pipeline attend et un exemple
 * tabulé par fichier, les mêmes que le guide `Preparing your files`.
 *
 * Sortie telle quelle de `StepUploadFiles`.
 */

import Link from 'next/link';
import { FileText } from 'lucide-react';
import { FORMAT_EXAMPLES } from './uploadSlots';

export default function FileFormatReference() {
  return (
    <details className="rounded-control border border-subtle bg-surface-2 px-4 py-3 text-body-sm">
      <summary className="cursor-pointer font-medium text-secondary select-none">
        <FileText className="inline h-4 w-4 mr-2 text-muted" />
        File format reference
      </summary>
      <div className="mt-3 space-y-3 text-caption text-secondary">
        <p>
          Save each file as <strong>tab-separated text</strong> (.tsv or .txt): the analysis
          pipeline reads tab-separated files. Full rules in{' '}
          <Link href="/docs/preparing-files" className="font-medium text-accent-ink underline underline-offset-2">
            Preparing your files
          </Link>.
        </p>
        <div>
          <p className="font-semibold text-primary">Count Matrix (TSV)</p>
          <p className="mt-1">
            First column <code>gene_id</code>, optional <code>gene_name</code>, then one column
            of raw integer counts per sample.
          </p>
          <pre className="mt-1 rounded-sm bg-surface border border-line p-2 overflow-x-auto">
            {FORMAT_EXAMPLES.matrix}
          </pre>
        </div>
        <div>
          <p className="font-semibold text-primary">Sample Metadata (TSV)</p>
          <p className="mt-1">
            A <code>sample_id</code> column (or <code>sample</code>, <code>sampleid</code>,{' '}
            <code>id</code>) whose values are the matrix column names, and a{' '}
            <code>condition</code> column (or <code>group</code>, <code>treatment</code>,{' '}
            <code>genotype</code>). Optional <code>batch</code>.
          </p>
          <pre className="mt-1 rounded-sm bg-surface border border-line p-2 overflow-x-auto">
            {FORMAT_EXAMPLES.samples}
          </pre>
        </div>
        <div>
          <p className="font-semibold text-primary">Contrast File (TSV) — optional</p>
          <p className="mt-1">
            Only needed if you upload comparisons instead of building them from the sample sheet
            conditions. Three columns: <code>comparison</code> (a unique name),{' '}
            <code>condition1</code> (the test condition) and <code>condition2</code> (the
            reference). A positive log2 fold change means higher in the test condition.
          </p>
          <pre className="mt-1 rounded-sm bg-surface border border-line p-2 overflow-x-auto">
            {FORMAT_EXAMPLES.contrasts}
          </pre>
        </div>
      </div>
    </details>
  );
}
