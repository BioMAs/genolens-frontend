'use client';

/**
 * Les réglages de méthode : l'expression différentielle (DESeq2 et ses filtres) et l'enrichissement
 * (espèce, bases, seuil des termes).
 *
 * Sortis de l'ancien écran de réglages (`StepAnalysisSettings`, retiré) sans changer un champ, une
 * borne ni une valeur envoyée : la nouvelle analyse les place dans ses réglages repliés. Les
 * réglages de classification hiérarchique n'en font pas partie — ils ne servaient qu'au lien de
 * l'écran « Résultats » de l'ancien assistant.
 */

import { AnalysisParams } from '@/types';
import { cn } from '@/lib/cn';
import type { EnrichmentConfig } from './methodDefaults';

// ─── Expression différentielle ────────────────────────────────────────────────

export function Deseq2Fields({
  params,
  onChange,
  hideDesign = false,
}: {
  params: AnalysisParams;
  onChange: (params: AnalysisParams) => void;
  /** Several factors mode: the design is the user's own, so the formula choice is not offered. */
  hideDesign?: boolean;
}) {
  return (
    <div className="p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {!hideDesign && (
        <SelectField
          label="Design formula"
          value={params.design}
          options={[
            { value: 'auto',            label: 'Auto-detect' },
            { value: 'condition',       label: '~ condition' },
            { value: 'batch_condition', label: '~ batch + condition' },
          ]}
          onChange={v => onChange({ ...params, design: v as AnalysisParams['design'] })}
          hint="Auto-detect works in most cases."
        />
      )}
      <NumberField
        label="FDR threshold (p-adj)"
        value={params.fdr}
        min={0.001} max={0.2} step={0.001}
        onChange={v => onChange({ ...params, fdr: v })}
        hint="Typically 0.05. Lower = more stringent."
      />
      <NumberField
        label="Fold-change"
        value={Math.round(2 ** params.min_log2fc * 100) / 100}
        min={1} max={10} step={0.1}
        onChange={v => onChange({ ...params, min_log2fc: Math.log2(v) })}
        hint="1.5 = 1.5-fold change (|log2FC| ≈ 0.585)"
      />
      <NumberField
        label="Min reads / sample"
        value={params.min_reads}
        min={0} max={10_000_000} step={10_000}
        onChange={v => onChange({ ...params, min_reads: v })}
        hint="Samples below this are excluded."
      />
      <NumberField
        label="Min genes / sample"
        value={params.min_genes}
        min={0} max={30_000} step={100}
        onChange={v => onChange({ ...params, min_genes: v })}
      />
      <NumberField
        label="Min count (per gene)"
        value={params.min_count}
        min={0} max={100} step={1}
        onChange={v => onChange({ ...params, min_count: v })}
        hint="Count a gene must reach in enough samples (next setting) to be kept."
      />
      <SelectField
        label="Samples reaching min count"
        value={String(params.min_reps)}
        options={[
          { value: 'auto', label: 'Auto (recommended)' },
          ...[2, 3, 4, 5, 6].map(n => ({ value: String(n), label: `${n} samples` })),
        ]}
        onChange={v => onChange({ ...params, min_reps: v === 'auto' ? 'auto' : Number(v) })}
        hint="Auto: as many samples as the smallest compared group. Keeps a gene expressed in a single condition, drops genes seen in fewer samples than any group holds."
      />
      <SelectField
        label="DEA method"
        value={params.de_method ?? 'all'}
        options={DEA_METHOD_OPTIONS}
        onChange={v => onChange({ ...params, de_method: v as AnalysisParams['de_method'] })}
        hint='"All three" calls DEGs with DESeq2; edgeR and limma show how many methods agree on each gene.'
      />
    </div>
  );
}

export const DEA_METHOD_OPTIONS = [
  { value: 'all',    label: 'All three, DESeq2 decides (recommended)' },
  { value: 'deseq2', label: 'DESeq2 only' },
  { value: 'limma',  label: 'limma-voom only' },
  { value: 'edger',  label: 'edgeR only' },
];

// ─── Enrichissement ───────────────────────────────────────────────────────────

export function EnrichmentFields({
  species,
  enrichment,
  categories,
  loading,
  onChangeSpecies,
  onChangeEnrichment,
  showSpecies = true,
}: {
  species: string;
  enrichment: EnrichmentConfig;
  /** Les bases d'anno.db de l'espèce (`useAnnoDbCategories`). */
  categories: string[];
  loading: boolean;
  onChangeSpecies: (species: string) => void;
  onChangeEnrichment: (cfg: EnrichmentConfig) => void;
  /** La ligne d'espèce ; la nouvelle analyse la montre hors des réglages repliés. */
  showSpecies?: boolean;
}) {
  const toggleDb = (id: string) => {
    const current = enrichment.databases;
    if (current === null) {
      // Switch from "all" to just the deselected set
      onChangeEnrichment({
        ...enrichment,
        databases: categories.filter(d => d !== id),
      });
    } else {
      const next = current.includes(id) ? current.filter(d => d !== id) : [...current, id];
      // If all selected, revert to null (= all)
      onChangeEnrichment({
        ...enrichment,
        databases: next.length === categories.length ? null : next,
      });
    }
  };

  const selectAllDbs = () => onChangeEnrichment({ ...enrichment, databases: null });
  const clearAllDbs  = () => onChangeEnrichment({ ...enrichment, databases: [] });

  const isDbSelected = (id: string) =>
    enrichment.databases === null || enrichment.databases.includes(id);

  return (
    <div className="p-4 space-y-4">
      {showSpecies && (
        <div className="flex items-center gap-2 rounded-sm bg-info-soft border border-info/30 px-3 py-2 text-caption text-info-ink">
          <span className="font-semibold shrink-0">Species:</span>
          <SpeciesSelect value={species} onChange={onChangeSpecies} />
        </div>
      )}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-caption font-medium text-secondary">
            {enrichment.databases === null
              ? 'All available databases (anno.db)'
              : enrichment.databases.length === 0
                ? 'No database selected — enrichment will be skipped'
                : `${enrichment.databases.length} databases selected`}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={selectAllDbs}
              className="text-caption text-accent-ink hover:underline">
              Select all
            </button>
            <button type="button" onClick={clearAllDbs}
              className="text-caption text-secondary hover:underline">
              Clear
            </button>
          </div>
        </div>
        {loading ? (
          <p className="text-caption text-muted">Loading databases...</p>
        ) : categories.length === 0 ? (
          <p className="text-caption text-muted">
            No categories found for &apos;{species}&apos;. All available databases will be used.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => toggleDb(cat)}
                className={cn(
                  'rounded-pill px-3 py-1 text-caption font-medium border transition-colors',
                  isDbSelected(cat) ? 'bg-accent border-accent text-on-accent' : 'bg-surface border-strong text-secondary hover:border-accent',
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>
      <NumberField
        label="Enrichment FDR threshold"
        value={enrichment.fdr}
        min={0.001} max={0.2} step={0.001}
        onChange={v => onChangeEnrichment({ ...enrichment, fdr: v })}
        hint="Adjusted p-value cutoff for enriched terms."
      />
    </div>
  );
}

// ─── Champs ───────────────────────────────────────────────────────────────────

export function SelectField({
  label, value, options, onChange, hint,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <div>
      <label className="block text-caption font-medium text-primary mb-1">{label}</label>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="block w-full rounded-sm border border-strong px-2.5 py-1.5 text-body-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {hint && <p className="mt-1 text-micro text-muted">{hint}</p>}
    </div>
  );
}

export function NumberField({
  label, value, min, max, step, onChange, hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <label className="block text-caption font-medium text-primary mb-1">{label}</label>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
        className="block w-full rounded-sm border border-strong px-2.5 py-1.5 text-body-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
      />
      {hint && <p className="mt-1 text-micro text-muted">{hint}</p>}
    </div>
  );
}

export const SPECIES_OPTIONS = [
  { value: 'human',     label: 'Homo sapiens (Human)' },
  { value: 'mouse',     label: 'Mus musculus (Mouse)' },
  { value: 'rat',       label: 'Rattus norvegicus (Rat)' },
  { value: 'zebrafish', label: 'Danio rerio (Zebrafish)' },
  { value: 'pig',       label: 'Sus scrofa (Pig)' },
];

/**
 * L'espèce proposée qui correspond à un organisme (celui d'une série GEO) : son nom scientifique
 * ou son nom courant, tels que les libellés les donnent (« Mus musculus (Mouse) »), sans tenir
 * compte de la casse. `null` quand aucune ne correspond, ou plusieurs (une série mixte) : l'espèce
 * choisie ne change alors pas.
 */
export function speciesFromOrganism(organism: string | undefined): string | null {
  const name = (organism ?? '').trim().toLowerCase();
  if (!name) return null;
  const matches = SPECIES_OPTIONS.filter(({ label }) => {
    const [, scientific = '', common = ''] = label.match(/^(.*) \((.*)\)$/) ?? [];
    return name.includes(scientific.toLowerCase()) || name === common.toLowerCase();
  });
  return matches.length === 1 ? matches[0].value : null;
}

export function SpeciesSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select
      value={value || 'human'}
      onChange={e => onChange(e.target.value)}
      className="rounded-sm border border-info/30 bg-surface px-2 py-0.5 text-caption text-info-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
    >
      {SPECIES_OPTIONS.map(o => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}
