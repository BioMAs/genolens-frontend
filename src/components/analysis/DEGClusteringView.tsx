'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Dataset } from '@/types';
import { ClusteringParams } from '@/components/heatmap/types';
import { useHeatmapData, type HeatmapGeneRow } from '@/components/heatmap/useHeatmapData';
import { MATRIX_SELECTION, type HeatmapGeneSelection } from '@/components/heatmap/degHeatmapPlan';
import { Loader2, Download } from 'lucide-react';
import ColorblindToggle from '@/components/ui/ColorblindToggle';
import { useChartTheme, useChartPalette, useChartScales } from '@/utils/chartTheme';
import { discreteScale } from '@/utils/chartScales';
import { buildPlotlyLayout, withDemoImageExport } from '@/utils/plotlyLayout';
import { useIsDemoAccount } from '@/hooks/useIsDemoAccount';
import { Layout, PlotData } from 'plotly.js';

const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface DEGClusteringViewProps {
  degDataset: Dataset;
  matrixDataset: Dataset;
  sampleIds?: string[];
  comparisonName: string;
  sampleConditionMap?: Record<string, string>;
  /** Plot these genes instead of the top DEGs — the current selection, say. */
  genesOverride?: HeatmapGeneRow[];
  /**
   * Which DEGs to draw and how to cluster them (`degHeatmapPlan`): every DEG at the fixed
   * thresholds by default. A selection (`genesOverride`) is drawn whole, UP and DOWN apart, as it
   * always was: its genes are the reader's, not a top to cut.
   */
  topDegs?: HeatmapGeneSelection;
}

type DisplayMode = 'expression' | 'log2fc';

// Default params: show ALL DEGs (top_n_genes: 0 = no limit)
const DEG_CLUSTERING_PARAMS: ClusteringParams = {
  top_n_genes: 0,
  method: 'ward',
  metric: 'euclidean',
  cluster_rows: true,
  cluster_cols: true,
};

export default function DEGClusteringView({
  degDataset,
  matrixDataset,
  sampleIds,
  comparisonName,
  sampleConditionMap,
  genesOverride,
  topDegs = MATRIX_SELECTION,
}: DEGClusteringViewProps) {
  const chartTheme = useChartTheme();
  const palette = useChartPalette();
  const isDemo = useIsDemoAccount();
  const [displayMode, setDisplayMode] = useState<DisplayMode>('expression');
  const scales = useChartScales();

  // If sampleIds is undefined or empty, ALL matrix samples will be shown
  // (happens when no metadata dataset is uploaded for the study).
  const hasSampleFilter = sampleIds && sampleIds.length > 0;

  const isTop = !genesOverride;
  const topN = isTop ? topDegs.topN : 0;
  const params = useMemo<ClusteringParams>(
    () => ({ ...DEG_CLUSTERING_PARAMS, top_n_genes: topN }),
    [topN]
  );

  const { loading, error, plotData, geneMetadata, isPreview } = useHeatmapData({
    degDataset,
    matrixDataset,
    sampleIds,
    comparisonName,
    params,
    thresholds: topDegs.thresholds,
    clusterTogether: isTop && topDegs.clusterTogether,
    genesOverride,
  });

  // ---- Loading / Error states ----
  if (loading && !plotData) {
    return (
      <div className="flex h-96 items-center justify-center bg-surface-2 rounded-control border-dashed">
        <Loader2 className="w-8 h-8 text-accent-ink animate-spin" />
        <span className="ml-2 text-secondary">Generating DEG heatmap…</span>
      </div>
    );
  }

  if (error && !plotData) {
    return (
      <div className="p-4 bg-danger-soft text-danger-ink rounded-sm border border-danger/30">
        <p className="font-semibold">Error</p>
        <p className="text-body-sm mt-1">{error}</p>
      </div>
    );
  }

  if (!plotData) return null;

  // ---- Data preparation ----
  const nDEGs = plotData.y.length;
  const nSamples = plotData.x.length;

  // DEG status per row: +1 = UP, -1 = DOWN
  const degStatus = plotData.logFCs.map(lfc => (lfc >= 0 ? 1 : -1));

  // Choose main z matrix and colorscale based on display mode
  let mainZ: number[][];
  let colorscale: string | [number, string][];
  let zmin: number | undefined;
  let zmax: number | undefined;
  let colorbarTitle: string;

  if (displayMode === 'expression') {
    mainZ = plotData.z;
    // Rampe sequentielle : le z-score est centre, mais la convention des
    // cartes de chaleur RNA-seq est une rampe continue, et la figure de
    // reference de cet ecran en est une.
    colorscale = scales.sequential;
    // z-scored by backend: clamp between -2 and 2 for visual clarity
    zmin = -2;
    zmax = 2;
    colorbarTitle = 'Scaled<br>expression';
  } else {
    // Replicate the gene's log2FC across all samples to fill the z matrix
    mainZ = plotData.logFCs.map(lfc => plotData.x.map(() => lfc));
    // Divergente, median sur la surface du panneau : 'RdBu' portait un blanc
    // cuit au milieu, donc un trou blanc au centre de la carte en sombre.
    colorscale = scales.diverging;
    zmin = -3;
    zmax = 3;
    colorbarTitle = 'Log2FC';
  }

  // Hover text matrix for main heatmap
  const hoverText = mainZ.map((row, rowIdx) =>
    row.map((value, colIdx) => {
      const geneId = plotData.y[rowIdx];
      const sample = plotData.x[colIdx];
      const meta = geneMetadata.get(geneId);
      let t = `<b>${geneId}</b><br>`;
      t += `Sample: ${sample}<br>`;
      if (displayMode === 'expression') {
        t += `Z-score: ${value.toFixed(2)}<br>`;
      } else {
        t += `Log2FC: ${value.toFixed(2)}<br>`;
      }
      if (meta) {
        t += `Log2FC: ${meta.logFC.toFixed(2)}<br>`;
        t += `padj: ${meta.padj.toExponential(2)}`;
      }
      t += '<extra></extra>';
      return t;
    })
  );

  // ---- Condition annotation track (above the heatmap columns) ----
  // Uses the sample→condition map already resolved by ComparisonDetail.
  const condPalette = palette.categorical;
  const sampleConditions = plotData.x.map((s) => sampleConditionMap?.[s]);
  const hasConditions = sampleConditions.some((c) => c != null);
  const uniqueConds = Array.from(new Set(sampleConditions.filter((c): c is string => c != null)));
  const condColors = uniqueConds.map((_, i) => condPalette[i % condPalette.length]);
  const condIndex = new Map(uniqueConds.map((c, i) => [c, i]));
  // z encoded to the middle of each discrete band; NaN for samples without a condition
  const condTrackZ = [
    sampleConditions.map((c) =>
      c != null && condIndex.has(c) ? (condIndex.get(c)! + 0.5) / Math.max(uniqueConds.length, 1) : NaN
    ),
  ];

  // ---- CSV export of the (clustered) matrix in display order ----
  const exportMatrixCSV = () => {
    const header = ['gene', 'logFC', 'padj', ...plotData.x];
    const lines = [header.join(',')];
    mainZ.forEach((row, i) => {
      const geneId = plotData.y[i];
      const meta = geneMetadata.get(geneId);
      const cells = [
        geneId,
        meta ? meta.logFC : plotData.logFCs[i],
        meta ? meta.padj : '',
        ...row.map((v) => (Number.isFinite(v) ? v : '')),
      ];
      lines.push(cells.join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deg_heatmap_${comparisonName}_${displayMode}.csv`.replace(/[^a-zA-Z0-9._-]/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  };

  // Multi-line title matching the reference figure style
  const dataLabel =
    displayMode === 'log2fc'
      ? 'log2FC'
      : topDegs.source === 'vst'
        ? 'VST, row z-score'
        : 'scaled(z-score normalized expression)';
  const titleText = [
    `<b>${comparisonName}</b>`,
    `n° samples: ${nSamples}`,
    `DEGs: ${nDEGs} features`,
    `Data: ${dataLabel}`,
  ].join('<br>');

  return (
    <div className="flex flex-col gap-3">
      {/* Warning: no sample filter */}
      {!hasSampleFilter && (
        <div className="flex items-start gap-2 bg-warning-soft border border-warning/30 rounded-sm px-3 py-2 text-caption text-warning-ink">
          <span className="mt-1">⚠️</span>
          <span>
            <strong>Metadata file missing</strong> — samples are not filtered for this comparison.
            All matrix samples are displayed. Upload a metadata (sample design) file to restrict the view to the samples of <em>{comparisonName}</em>.
          </span>
        </div>
      )}
      {/* Controls bar */}
      <div className="flex items-center gap-6 flex-wrap bg-surface rounded-control px-4 py-2.5">
        <span className="text-body-sm font-medium text-primary">Displayed value:</span>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="degDisplayMode"
              value="expression"
              checked={displayMode === 'expression'}
              onChange={() => setDisplayMode('expression')}
              className="text-brand-primary"
            />
            <span className="text-body-sm text-primary">Normalized expression (z-score)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="degDisplayMode"
              value="log2fc"
              checked={displayMode === 'log2fc'}
              onChange={() => setDisplayMode('log2fc')}
              className="text-brand-primary"
            />
            <span className="text-body-sm text-primary">Log2FC</span>
          </label>
        </div>

        <div className="flex-1" />

        {isPreview && (
          <span className="text-caption text-warning-ink flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" />
            Preview (loading full data…)
          </span>
        )}
        {loading && plotData && (
          <span className="text-caption text-accent-ink flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" />
            Updating…
          </span>
        )}

        <button
          onClick={exportMatrixCSV}
          className="inline-flex items-center gap-2 text-caption text-secondary hover:text-primary"
          title="Export the clustered matrix (genes × samples, in display order) as CSV"
        >
          <Download className="w-3.5 h-3.5" /> Export matrix (.csv)
        </button>

        <ColorblindToggle />
      </div>

      {/* Plotly heatmap with DEG-status sidebar */}
      <div
        className="bg-surface rounded-control overflow-hidden"
        style={{ height: Math.max(600, Math.min(nDEGs * 1.2 + 200, 900)) }}
      >
        <Plot
          data={[
            // ── Top track: sample condition annotation ────────────────────
            ...(hasConditions
              ? [{
                  type: 'heatmap',
                  z: condTrackZ,
                  x: plotData.x,
                  y: ['Condition'],
                  colorscale: discreteScale(condColors),
                  zmin: 0,
                  zmax: 1,
                  showscale: false,
                  hovertext: [plotData.x.map((s) => `${s}<br>Condition: ${sampleConditionMap?.[s] ?? '—'}`)],
                  hoverinfo: 'text',
                  xaxis: 'x',
                  yaxis: 'y2',
                } as unknown as Partial<PlotData>]
              : []),

            // ── Left sidebar: UP/DOWN status ──────────────────────────────
            {
              type: 'heatmap',
              z: degStatus.map(v => [v]),
              x: ['DEG'],
              y: plotData.y,
              colorscale: scales.direction,
              zmin: -1,
              zmax: 1,
              showscale: false,
              hovertemplate:
                '%{y}<br>%{customdata}<extra></extra>',
              customdata: degStatus.map(v => [v === 1 ? 'UP ▲' : 'DOWN ▼']),
              xaxis: 'x2',
              yaxis: 'y',
            } as Partial<PlotData>,

            // ── Main expression / log2FC heatmap ─────────────────────────
            {
              type: 'heatmap',
              z: mainZ,
              x: plotData.x,
              y: plotData.y,
              colorscale,
              reversescale: false,
              zmin,
              zmax,
              showscale: true,
              hovertext: hoverText,
              hoverinfo: 'text',
              colorbar: {
                title: { text: colorbarTitle, side: 'right' },
                thickness: 15,
                len: 0.5,
                x: 1.02,
                tickfont: { size: 10 },
                titlefont: { size: 11 },
              },
              xaxis: 'x',
              yaxis: 'y',
            } as unknown as Partial<PlotData>,
          ]}
          // La fabrique prend la mise en page en ARGUMENT. Etalee en
          // dernier — ce qu'elle etait — elle remplacait `xaxis`, `yaxis`
          // et `margin` en bloc : la barre laterale des statuts DEG
          // perdait son domaine et chevauchait la carte, les genes
          // partaient du bas faute de `autorange: 'reversed'`, et le
          // titre etait rogne par une marge haute de 16 au lieu de 140.
          layout={buildPlotlyLayout(chartTheme, {
            autosize: true,
            // sidebar occupies ~4% of width, main heatmap the rest
            xaxis: {
              domain: [0.055, 1.0],
              tickangle: -45,
              side: 'bottom',
              tickfont: { size: 10 },
              showgrid: false,
              title: { text: '' },
              automargin: true,
            },
            xaxis2: {
              domain: [0.0, 0.045],
              showticklabels: false,
              showgrid: false,
              fixedrange: true,
            },
            yaxis: {
              autorange: 'reversed',
              showticklabels: false,
              ticks: '',
              showgrid: false,
              domain: hasConditions ? [0.0, 0.93] : [0.0, 1.0],
            },
            // Condition annotation track (thin row at the top, aligned to columns)
            yaxis2: {
              domain: [0.95, 1.0],
              showticklabels: false,
              ticks: '',
              showgrid: false,
              fixedrange: true,
            },
            title: {
              text: titleText,
              font: { size: 12, family: 'monospace' },
              x: 0.5,
              xanchor: 'center',
            },
            // `paper_bgcolor: 'white'` et `plot_bgcolor: 'white'` etaient poses
            // ici en dur : la carte de chaleur rendait un rectangle blanc au
            // milieu d'une application en theme sombre. La fabrique les fixe.
            margin: { l: 55, r: 90, b: 120, t: 140 },
          }) as Partial<Layout>}
          useResizeHandler={true}
          style={{ width: '100%', height: '100%' }}
          config={withDemoImageExport(
            {
              displayModeBar: true,
              modeBarButtonsToRemove: ['lasso2d', 'select2d'],
              displaylogo: false,
              toImageButtonOptions: {
                format: 'png',
                filename: `deg_heatmap_${comparisonName}`,
                scale: 2,
              },
            },
            isDemo,
            `deg_heatmap_${comparisonName}`,
          )}
        />
      </div>

      {/* Legend strip */}
      <div className="flex flex-wrap items-center gap-6 text-caption text-secondary bg-surface-2 rounded-sm px-4 py-2">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded-sm" style={{ backgroundColor: scales.directionColors.down }} />
          <span>DOWN-regulated</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded-sm" style={{ backgroundColor: scales.directionColors.up }} />
          <span>UP-regulated</span>
        </div>
        {hasConditions && (
          <>
            <span className="text-muted" aria-hidden>|</span>
            <span className="text-secondary">Condition:</span>
            {uniqueConds.map((c, i) => (
              <div key={c} className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-sm" style={{ backgroundColor: condColors[i] }} />
                <span>{c}</span>
              </div>
            ))}
          </>
        )}
        <span className="text-muted" aria-hidden>|</span>
        <span className="text-secondary">
          Comparison: <strong className="text-primary">{comparisonName}</strong> — {nSamples} samples, {nDEGs} DEGs
        </span>
      </div>
      {isTop && topDegs.topN > 0 && (
        <p className="text-caption text-muted">
          {`The ${topDegs.topN} DEGs with the smallest adjusted p-value (padj ≤ ${topDegs.thresholds.padj}, |log2FC| ≥ ${topDegs.thresholds.logfc})${
            topDegs.source === 'vst' ? ", on the analysis' VST matrix" : ''
          }, z-scored per gene${
            topDegs.clusterTogether ? ' and clustered together (Ward, euclidean distance)' : ''
          }.`}
        </p>
      )}
    </div>
  );
}
