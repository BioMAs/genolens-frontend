'use client';

/**
 * La corrélation entre les échantillons d'une analyse, sur sa VST : la carte « sample heatmap » du
 * pipeline SciLicium (`plot_sample_heatmap.R`). Spearman sur tous les gènes de la VST, échantillons
 * rangés par un regroupement hiérarchique complet des lignes de la matrice, comme pheatmap par
 * défaut ; une bande en tête donne le groupe de chaque échantillon.
 *
 * **Calculée à la demande.** Elle lit toute la VST dans le navigateur (`useSampleCorrelation`) :
 * rien n'est demandé tant que le lecteur ne l'a pas voulu, et au-delà de
 * `MAX_CORRELATION_CELLS` valeurs, pas du tout.
 *
 * Les groupes sont ceux de « DEG patterns » : la feuille de l'analyse lue par sa colonne de
 * condition, ou les cellules d'un plan à plusieurs facteurs.
 */

import { useState } from 'react';
import dynamic from 'next/dynamic';
import type { Layout, PlotData } from 'plotly.js';
import { Button } from '@/components/ui/button';
import { useIsDemoAccount } from '@/hooks/useIsDemoAccount';
import { useSampleConditionMap } from '@/hooks/useSampleConditionMap';
import {
  MAX_CORRELATION_CELLS,
  useSampleCorrelation,
  vstShapeOf,
  type SampleCorrelationResult,
} from '@/hooks/useSampleCorrelation';
import { discreteScale } from '@/utils/chartScales';
import { useChartPalette, useChartScales, useChartTheme } from '@/utils/chartTheme';
import { buildPlotlyLayout, withDemoImageExport } from '@/utils/plotlyLayout';
import type { Dataset, SelfServiceAnalysis } from '@/types';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

/** Au-delà, les noms d'échantillons se chevauchent : seul le survol les donne. */
const MAX_LABELLED_SAMPLES = 60;

interface SampleCorrelationProps {
  analysis: SelfServiceAnalysis;
  vst: Dataset;
  samplesDataset: Dataset | undefined;
  sampleCells?: Record<string, string> | null;
}

const count = (n: number) => n.toLocaleString('en-US');

export default function SampleCorrelation(props: SampleCorrelationProps) {
  const [requested, setRequested] = useState(false);
  const shape = vstShapeOf(props.vst);

  if (shape && shape.genes * shape.samples > MAX_CORRELATION_CELLS) {
    return (
      <p className="text-body-sm text-muted">
        {`Too large to compute here: ${count(shape.genes)} genes over ${count(shape.samples)} samples.`}
      </p>
    );
  }
  if (!requested) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-body-sm text-secondary">
          {shape
            ? `Spearman correlation between samples over the ${count(shape.genes)} genes of the normalized (VST) matrix.`
            : 'Spearman correlation between samples over every gene of the normalized (VST) matrix.'}
        </p>
        <Button variant="outline" size="sm" onClick={() => setRequested(true)}>
          Compute sample correlation
        </Button>
      </div>
    );
  }
  return <CorrelationFigure {...props} />;
}

function CorrelationFigure({ analysis, vst, samplesDataset, sampleCells }: SampleCorrelationProps) {
  const { data, isError } = useSampleCorrelation(vst, true);
  const { data: conditions } = useSampleConditionMap(samplesDataset, {
    conditionColumn: analysis.params?.condition_column ?? null,
    sampleCells,
  });

  if (isError) {
    return <p className="text-body-sm text-muted">The normalized matrix could not be read.</p>;
  }
  if (!data) {
    return (
      <p role="status" className="text-body-sm text-muted">
        Computing the sample correlation…
      </p>
    );
  }
  if (data.samples.length < 2) {
    return <p className="text-body-sm text-muted">Not enough samples to correlate.</p>;
  }
  return <CorrelationHeatmap analysis={analysis} correlation={data} conditions={conditions} />;
}

function CorrelationHeatmap({
  analysis,
  correlation,
  conditions,
}: {
  analysis: SelfServiceAnalysis;
  correlation: SampleCorrelationResult;
  conditions: Record<string, string> | undefined;
}) {
  const chartTheme = useChartTheme();
  const palette = useChartPalette();
  const scales = useChartScales();
  const isDemo = useIsDemoAccount();
  const { samples, matrix, genes, truncated } = correlation;

  // L'échelle part du plus faible coefficient hors diagonale : sur une VST ils sont tous proches
  // de 1, et une échelle de 0 à 1 les peindrait d'une seule couleur.
  const offDiagonal = matrix.flatMap((row, i) => row.filter((value, j) => i !== j && Number.isFinite(value)));
  const zmin = offDiagonal.length > 0 ? Math.floor(Math.min(...offDiagonal) * 100) / 100 : 0;

  const sampleConditions = samples.map((sample) => conditions?.[sample]);
  const groups = Array.from(new Set(sampleConditions.filter((c): c is string => c != null)));
  const groupColors = groups.map((_, i) => palette.categorical[i % palette.categorical.length]);
  const groupIndex = new Map(groups.map((group, i) => [group, i]));
  const hasGroups = groups.length > 0;

  const hoverText = matrix.map((row, i) =>
    row.map((value, j) =>
      Number.isFinite(value)
        ? `${samples[i]} × ${samples[j]}<br>Spearman ρ = ${value.toFixed(3)}`
        : `${samples[i]} × ${samples[j]}<br>Spearman ρ: undefined`
    )
  );
  const labelled = samples.length <= MAX_LABELLED_SAMPLES;
  const filename = `sample_correlation_${analysis.name}`.replace(/[^a-zA-Z0-9._-]/g, '_');

  return (
    <figure className="space-y-2">
      <div
        className="rounded-control bg-surface"
        style={{ height: Math.max(420, Math.min(samples.length * 22 + 220, 820)) }}
      >
        <Plot
          data={[
            ...(hasGroups
              ? [
                  {
                    type: 'heatmap',
                    z: [
                      sampleConditions.map((c) =>
                        c != null && groupIndex.has(c) ? (groupIndex.get(c)! + 0.5) / groups.length : NaN
                      ),
                    ],
                    x: samples,
                    y: ['Group'],
                    colorscale: discreteScale(groupColors),
                    zmin: 0,
                    zmax: 1,
                    showscale: false,
                    hovertext: [samples.map((s) => `${s}<br>Group: ${conditions?.[s] ?? '—'}`)],
                    hoverinfo: 'text',
                    xaxis: 'x',
                    yaxis: 'y2',
                  } as unknown as Partial<PlotData>,
                ]
              : []),
            {
              type: 'heatmap',
              z: matrix,
              x: samples,
              y: samples,
              colorscale: scales.sequential,
              zmin,
              zmax: 1,
              hovertext: hoverText,
              hoverinfo: 'text',
              colorbar: {
                title: { text: 'Spearman ρ', side: 'right' },
                thickness: 14,
                len: 0.6,
                tickfont: { size: 10 },
              },
              xaxis: 'x',
              yaxis: 'y',
            } as unknown as Partial<PlotData>,
          ]}
          layout={
            buildPlotlyLayout(chartTheme, {
              autosize: true,
              xaxis: {
                tickangle: -45,
                showticklabels: labelled,
                tickfont: { size: 10 },
                showgrid: false,
                automargin: true,
              },
              yaxis: {
                autorange: 'reversed',
                showticklabels: labelled,
                tickfont: { size: 10 },
                showgrid: false,
                automargin: true,
                domain: hasGroups ? [0, 0.93] : [0, 1],
              },
              yaxis2: {
                domain: [0.95, 1],
                showticklabels: false,
                ticks: '',
                showgrid: false,
                fixedrange: true,
              },
              margin: { l: 40, r: 40, b: 40, t: 16 },
            }) as Partial<Layout>
          }
          useResizeHandler
          style={{ width: '100%', height: '100%' }}
          config={withDemoImageExport(
            {
              displayModeBar: true,
              modeBarButtonsToRemove: ['lasso2d', 'select2d'],
              displaylogo: false,
              toImageButtonOptions: { format: 'png', filename, scale: 2 },
            },
            isDemo,
            filename
          )}
        />
      </div>
      {hasGroups && (
        <div className="flex flex-wrap items-center gap-4 text-caption text-secondary">
          {groups.map((group, i) => (
            <span key={group} className="inline-flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: groupColors[i] }} aria-hidden />
              {group}
            </span>
          ))}
        </div>
      )}
      <figcaption className="text-caption text-muted">
        {`Spearman correlation between the ${count(samples.length)} samples over ${count(genes)} genes of the normalized (VST) matrix${
          truncated ? ' (the first genes only: the matrix is larger than one read)' : ''
        }, samples ordered by hierarchical clustering. Replicates of one group should correlate best with each other.`}
      </figcaption>
    </figure>
  );
}
