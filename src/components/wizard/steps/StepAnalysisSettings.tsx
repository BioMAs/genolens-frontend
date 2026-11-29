'use client';

import React, { useEffect, useState } from 'react';
import { AnalysisParams } from '@/types';
import { ChevronRight, Info, Settings, Zap } from 'lucide-react';
import { useAnnoDbCategories } from '@/hooks/useAnalyses';
import { cn } from '@/lib/cn';
import {
  Deseq2Fields,
  EnrichmentFields,
  NumberField,
  SelectField,
  SpeciesSelect,
} from '@/components/new-analysis/MethodFields';

const MODE_KEY = 'genolens:analysis-mode';

export const DEFAULT_DESEQ2_PARAMS: AnalysisParams = {
  design:     'auto',
  fdr:        0.05,
  min_log2fc: Math.log2(1.5),
  min_reads:  100_000,
  min_genes:  500,
  min_count:  10,
  min_reps:   'auto',
  threads:    1,
  de_method:  'all',
};

export interface ClusteringConfig {
  top_n_genes: number;
  method: 'ward' | 'complete' | 'average';
  metric: 'euclidean' | 'pearson' | 'spearman';
  cluster_rows: boolean;
  cluster_cols: boolean;
}

export const DEFAULT_CLUSTERING: ClusteringConfig = {
  top_n_genes: 500,
  method:      'ward',
  metric:      'euclidean',
  cluster_rows: true,
  cluster_cols: true,
};

export interface EnrichmentConfig {
  databases: string[] | null;  // null = all available databases
  fdr: number;
}

export const DEFAULT_ENRICHMENT: EnrichmentConfig = {
  databases: null,  // use all by default
  fdr:       0.05,
};

// ─── Props ────────────────────────────────────────────────────────────────────
interface StepAnalysisSettingsProps {
  analysisName: string;
  deseq2Params: AnalysisParams;
  clusteringConfig: ClusteringConfig;
  enrichmentConfig: EnrichmentConfig;
  species: string;
  onChangeName:       (name: string)              => void;
  onChangeDeseq2:     (params: AnalysisParams)    => void;
  onChangeClustering: (cfg: ClusteringConfig)     => void;
  onChangeEnrichment: (cfg: EnrichmentConfig)     => void;
  onChangeSpecies:    (species: string)           => void;
  onContinue: () => void;
  onBack: () => void;
}

export default function StepAnalysisSettings({
  analysisName,
  deseq2Params,
  clusteringConfig,
  enrichmentConfig,
  species,
  onChangeName,
  onChangeDeseq2,
  onChangeClustering,
  onChangeEnrichment,
  onChangeSpecies,
  onContinue,
  onBack,
}: StepAnalysisSettingsProps) {
  const [mode, setMode] = useState<'standard' | 'advanced'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem(MODE_KEY) as 'standard' | 'advanced') ?? 'standard';
    }
    return 'standard';
  });

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode);
  }, [mode]);

  const { data: annoData, isLoading: annoLoading } = useAnnoDbCategories(species || 'human', mode === 'advanced');
  const availableCategories: string[] = annoData?.categories ?? [];

  const canContinue = analysisName.trim().length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-heading text-primary">Analysis Settings</h2>
        <p className="mt-1 text-body-sm text-secondary">
          Configure how your analysis will run. You can always re-run with different settings.
        </p>
      </div>

      {/* Analysis name */}
      <div>
        <label htmlFor="analysis-name" className="block text-body-sm font-medium text-primary mb-1">
          Analysis Name <span className="text-danger-ink">*</span>
        </label>
        <input
          id="analysis-name"
          type="text"
          value={analysisName}
          onChange={e => onChangeName(e.target.value)}
          placeholder="e.g. Treatment A vs Control — Batch 1"
          className="block w-full rounded-control border border-strong px-3 py-2 text-body-sm shadow-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
        />
      </div>

      {/* Mode toggle */}
      <div className="flex items-center gap-1 rounded-control bg-surface-2 p-1 w-fit">
        <button
          type="button"
          onClick={() => setMode('standard')}
          className={cn(
            'flex items-center gap-2 rounded-sm px-4 py-1.5 text-body-sm font-medium transition-colors',
            mode === 'standard' ? 'bg-surface text-primary shadow-sm' : 'text-secondary hover:text-primary',
          )}
        >
          <Zap className="h-3.5 w-3.5" />
          Standard
        </button>
        <button
          type="button"
          onClick={() => setMode('advanced')}
          className={cn(
            'flex items-center gap-2 rounded-sm px-4 py-1.5 text-body-sm font-medium transition-colors',
            mode === 'advanced' ? 'bg-surface text-primary shadow-sm' : 'text-secondary hover:text-primary',
          )}
        >
          <Settings className="h-3.5 w-3.5" />
          Advanced
        </button>
      </div>

      {/* Standard mode — read-only summary */}
      {mode === 'standard' && (
        <div className="rounded-card border border-accent-ring bg-accent-soft p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-accent-ink" />
            <p className="text-body-sm font-semibold text-accent-ink">
              Standard mode — recommended defaults will be used
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 text-body-sm">
            <SummaryCard
              title="Analysis"
              items={[
                `FDR threshold: ${deseq2Params.fdr}`,
                `Fold-change: ${(2 ** deseq2Params.min_log2fc).toFixed(2)}×`,
                `Design: ${deseq2Params.design}`,
                `Gene filter: ≥ ${deseq2Params.min_count} counts in ${
                  deseq2Params.min_reps === 'auto'
                    ? 'as many samples as the smallest group'
                    : `${deseq2Params.min_reps} samples`
                }`,
              ]}
            />
            <SummaryCard
              title="Clustering"
              items={[
                `Method: ${clusteringConfig.method}`,
                `Metric: ${clusteringConfig.metric}`,
                `Top N genes: ${clusteringConfig.top_n_genes}`,
              ]}
            />
            <div className="rounded-card bg-surface border border-accent-ring p-3">
              <p className="text-caption font-semibold text-accent-ink mb-2">Enrichment</p>
              <ul className="space-y-1">
                <li className="text-caption text-secondary">
                  <label className="block text-caption text-secondary mb-1">Species</label>
                  <SpeciesSelect value={species} onChange={onChangeSpecies} />
                </li>
                <li className="text-caption text-secondary">
                  {`Databases: ${enrichmentConfig.databases === null ? 'All (anno.db)' : enrichmentConfig.databases.length === 0 ? 'None (enrichment skipped)' : enrichmentConfig.databases.join(', ')}`}
                </li>
                <li className="text-caption text-secondary">{`FDR: ${enrichmentConfig.fdr}`}</li>
              </ul>
            </div>
          </div>
          <p className="text-caption text-accent-ink">
            Switch to Advanced mode to customise any of these parameters.
          </p>
        </div>
      )}

      {/* Advanced mode */}
      {mode === 'advanced' && (
        <div className="space-y-4">
          {/* Analysis params */}
          <details open className="rounded-card border border-line overflow-hidden">
            <summary className="cursor-pointer select-none bg-surface-2 px-4 py-3 text-body-sm font-semibold text-primary hover:bg-hover">
              Analysis Parameters
            </summary>
            <Deseq2Fields params={deseq2Params} onChange={onChangeDeseq2} />
          </details>

          {/* Clustering params */}
          <details className="rounded-card border border-line overflow-hidden">
            <summary className="cursor-pointer select-none bg-surface-2 px-4 py-3 text-body-sm font-semibold text-primary hover:bg-hover">
              Clustering Parameters
              <span className="ml-2 text-caption font-normal text-muted">(applied when you explore clustering after analysis)</span>
            </summary>
            <div className="p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <NumberField
                label="Top N genes"
                value={clusteringConfig.top_n_genes}
                min={50} max={5000} step={50}
                onChange={v => onChangeClustering({ ...clusteringConfig, top_n_genes: v })}
                hint="Most variable genes used for heatmap."
              />
              <SelectField
                label="Linkage method"
                value={clusteringConfig.method}
                options={[
                  { value: 'ward',     label: 'Ward' },
                  { value: 'complete', label: 'Complete' },
                  { value: 'average',  label: 'Average' },
                ]}
                onChange={v => onChangeClustering({ ...clusteringConfig, method: v as ClusteringConfig['method'] })}
              />
              <SelectField
                label="Distance metric"
                value={clusteringConfig.metric}
                options={[
                  { value: 'euclidean', label: 'Euclidean' },
                  { value: 'pearson',   label: 'Pearson correlation' },
                  { value: 'spearman',  label: 'Spearman correlation' },
                ]}
                onChange={v => onChangeClustering({ ...clusteringConfig, metric: v as ClusteringConfig['metric'] })}
              />
            </div>
          </details>

          {/* Enrichment params */}
          <details className="rounded-card border border-line overflow-hidden">
            <summary className="cursor-pointer select-none bg-surface-2 px-4 py-3 text-body-sm font-semibold text-primary hover:bg-hover">
              Enrichment Databases
              <span className="ml-2 text-caption font-normal text-muted">(applied when you explore enrichment after analysis)</span>
            </summary>
            <EnrichmentFields
              species={species}
              enrichment={enrichmentConfig}
              categories={availableCategories}
              loading={annoLoading}
              onChangeSpecies={onChangeSpecies}
              onChangeEnrichment={onChangeEnrichment}
            />
          </details>
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-control border border-strong px-4 py-2 text-body-sm font-medium text-primary hover:bg-hover"
        >
          ← Back
        </button>
        <button
          type="button"
          disabled={!canContinue}
          onClick={onContinue}
          className="inline-flex items-center gap-2 rounded-control bg-accent px-5 py-2.5 text-body-sm font-semibold text-on-accent shadow hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Review & Launch
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Small field components ───────────────────────────────────────────────────
function SummaryCard({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-card bg-surface border border-accent-ring p-3">
      <p className="text-caption font-semibold text-accent-ink mb-2">{title}</p>
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li key={i} className="text-caption text-secondary">{item}</li>
        ))}
      </ul>
    </div>
  );
}
