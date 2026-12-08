'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Data, Layout } from 'plotly.js';
import { Loader2, X } from 'lucide-react';
import type { PhytoProximityPoint } from '@/types/phyto';
import { usePhytoProximity } from '@/hooks/usePhytoAddon';
import { useIsDemoAccount } from '@/hooks/useIsDemoAccount';
import { useChartTheme } from '@/utils/chartTheme';
import { buildPlotlyLayout, withDemoImageExport } from '@/utils/plotlyLayout';
import {
  CLASS_ORDER,
  NOT_SIGNIFICANT_COLOR,
  Q_THRESHOLD,
  classColor,
  formatQ,
  formatScore,
  genesPreview,
  negLog10Q,
} from './phytoFormat';

const Plot = dynamic(() => import('react-plotly.js'), {
  ssr: false,
  loading: () => <div className="flex h-[26rem] items-center justify-center text-body-sm text-muted">Loading plot…</div>,
});

interface ClickEvent {
  points?: { curveNumber: number; pointNumber: number }[];
}

interface Group {
  name: string;
  significant: boolean;
  color: string;
  points: PhytoProximityPoint[];
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function hoverText(p: PhytoProximityPoint): string {
  return [
    `<b>${escapeHtml(p.reference)}</b>`,
    escapeHtml(p.class),
    `${escapeHtml(p.source)} · ${escapeHtml(p.species)}`,
    `score ${formatScore(p.score)} · q ${formatQ(p.q)}`,
    `genes: ${escapeHtml(genesPreview(p.genes, p.n_genes_driving))}`,
  ].join('<br>');
}

/** Non-significant points first (drawn underneath), then one group per class in legend order. */
export function groupProximityPoints(points: PhytoProximityPoint[]): Group[] {
  const ns: PhytoProximityPoint[] = [];
  const byClass = new Map<string, PhytoProximityPoint[]>();
  for (const p of points) {
    if (!(p.q <= Q_THRESHOLD)) {
      ns.push(p);
      continue;
    }
    const list = byClass.get(p.class) ?? [];
    list.push(p);
    byClass.set(p.class, list);
  }
  const classes = [
    ...CLASS_ORDER.filter((c) => byClass.has(c)),
    ...Array.from(byClass.keys()).filter((c) => !CLASS_ORDER.includes(c)),
  ];
  return [
    { name: 'Not significant', significant: false, color: NOT_SIGNIFICANT_COLOR, points: ns },
    ...classes.map((c) => ({ name: c, significant: true, color: classColor(c), points: byClass.get(c) ?? [] })),
  ];
}

function ReferenceCard({ point, onClose }: { point: PhytoProximityPoint; onClose: () => void }) {
  const capped = point.n_genes_driving > point.genes.length;
  return (
    <aside
      aria-label={`Reference ${point.reference}`}
      className="rounded-card border border-line bg-surface p-4 text-body-sm text-primary"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <h4 className="font-semibold">{point.reference}</h4>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reference card"
          className="rounded-control p-1 text-muted hover:bg-hover hover:text-primary"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-caption">
        <dt className="text-muted">Class</dt>
        <dd className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block h-2.5 w-2.5 rounded-pill"
            style={{ background: classColor(point.class) }}
          />
          {point.class}
        </dd>
        <dt className="text-muted">Source</dt>
        <dd>{point.source}</dd>
        <dt className="text-muted">Species</dt>
        <dd>{point.species}</dd>
        <dt className="text-muted">Signature</dt>
        <dd className="break-all">{point.signature}</dd>
        <dt className="text-muted">Score</dt>
        <dd className="tabular-nums">{formatScore(point.score)}</dd>
        <dt className="text-muted">q</dt>
        <dd className="tabular-nums">{formatQ(point.q)}</dd>
        <dt className="text-muted">Genes</dt>
        <dd className="tabular-nums">
          {point.n_genes_driving} driving / {point.n_genes} in the signature
        </dd>
        <dt className="text-muted">OmicSkin active</dt>
        <dd>{point.omicskin_active ? 'Yes' : 'No'}</dd>
      </dl>
      <p className="mt-3 text-caption font-semibold text-secondary">
        Driving genes{capped ? ` (first ${point.genes.length} of ${point.n_genes_driving})` : ''}
      </p>
      <p className="mt-1 break-words font-mono text-caption text-primary">
        {point.genes.length ? point.genes.join(', ') : '—'}
      </p>
    </aside>
  );
}

/** Figure A: every reference signature by connectivity score and −log10 q. */
export default function ProximityMap({ url, filename }: { url: string | undefined; filename: string }) {
  const { data, isLoading, error } = usePhytoProximity(url);
  const theme = useChartTheme();
  const isDemo = useIsDemoAccount();
  const [picked, setPicked] = useState<PhytoProximityPoint | null>(null);

  const groups = useMemo(() => groupProximityPoints(data?.points ?? []), [data]);

  const traces = useMemo<Data[]>(
    () =>
      groups.map((g) => ({
        type: 'scattergl' as const,
        mode: 'markers' as const,
        name: `${g.name} (${g.points.length})`,
        x: g.points.map((p) => p.score),
        y: g.points.map((p) => negLog10Q(p.q)),
        text: g.points.map(hoverText),
        hoverinfo: 'text' as const,
        marker: {
          color: g.color,
          size: g.significant ? 7 : 4,
          opacity: g.significant ? 0.9 : 0.7,
          line: { width: 0 },
        },
      })),
    [groups],
  );

  const layout = useMemo<Partial<Layout>>(
    () =>
      buildPlotlyLayout(theme, {
        hovermode: 'closest',
        dragmode: 'pan',
        showlegend: true,
        legend: { orientation: 'h', y: -0.18, font: { color: theme.inkSubtle, size: 11 } },
        margin: { l: 56, r: 16, t: 12, b: 48 },
        xaxis: { title: { text: 'Connectivity score' }, zeroline: false },
        yaxis: { title: { text: '−log10 q' }, zeroline: false, rangemode: 'tozero' },
        shapes: [
          {
            type: 'line',
            xref: 'paper',
            x0: 0,
            x1: 1,
            y0: negLog10Q(Q_THRESHOLD),
            y1: negLog10Q(Q_THRESHOLD),
            line: { color: theme.axis, width: 1, dash: 'dash' },
          },
          {
            type: 'line',
            yref: 'paper',
            x0: 0,
            x1: 0,
            y0: 0,
            y1: 1,
            line: { color: theme.axis, width: 1 },
          },
        ],
      }) as Partial<Layout>,
    [theme],
  );

  const handleClick = useCallback(
    (event: ClickEvent) => {
      const hit = event.points?.[0];
      if (!hit) return;
      const point = groups[hit.curveNumber]?.points[hit.pointNumber];
      if (point) setPicked(point);
    },
    [groups],
  );

  // react-plotly binds `onClick` once and does not bind it again when Plotly rebuilds the graph
  // (its own listeners are purged then, as under React's development double mount). The click
  // is also bound on every init and update, through one stable listener: binding it twice is a
  // no-op, and picking the same point twice is too.
  const clickRef = useRef(handleClick);
  useEffect(() => {
    clickRef.current = handleClick;
  }, [handleClick]);
  const [listener] = useState(() => (event: ClickEvent) => clickRef.current(event));
  const bindClick = useCallback(
    (_figure: unknown, graph: unknown) => {
      const gd = graph as {
        on?: (name: string, fn: (event: ClickEvent) => void) => void;
        removeListener?: (name: string, fn: (event: ClickEvent) => void) => void;
      };
      gd.removeListener?.('plotly_click', listener);
      gd.on?.('plotly_click', listener);
    },
    [listener],
  );

  if (isLoading) {
    return (
      <div className="flex h-[26rem] items-center justify-center text-muted" aria-label="Loading Figure A">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (error || !data) {
    return <p className="py-10 text-center text-body-sm text-secondary">The proximity map could not be loaded.</p>;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="h-[28rem] w-full" data-testid="phyto-proximity-plot">
        <Plot
          data={traces}
          layout={layout}
          onClick={handleClick}
          onInitialized={bindClick}
          onUpdate={bindClick}
          useResizeHandler
          style={{ width: '100%', height: '100%' }}
          config={withDemoImageExport(
            {
              displaylogo: false,
              responsive: true,
              modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d', 'toggleSpikelines'],
            },
            isDemo,
            filename,
          )}
        />
      </div>
      {picked ? (
        <ReferenceCard point={picked} onClose={() => setPicked(null)} />
      ) : (
        <p className="self-start rounded-card border border-dashed border-line p-4 text-caption text-muted">
          Click a point to open its reference card: class, source, species, score, q and its driving genes.
        </p>
      )}
    </div>
  );
}
