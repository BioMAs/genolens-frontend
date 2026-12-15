'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Data, Layout } from 'plotly.js';
import { Loader2, Search } from 'lucide-react';
import type { PhytoProximityPoint } from '@/types/phyto';
import { usePhytoProximity } from '@/hooks/usePhytoAddon';
import { useIsDemoAccount } from '@/hooks/useIsDemoAccount';
import { useChartTheme } from '@/utils/chartTheme';
import { buildPlotlyLayout, withDemoImageExport } from '@/utils/plotlyLayout';
import ActiveCard from './ActiveCard';
import {
  CLASS_ORDER,
  NOT_SIGNIFICANT_COLOR,
  Q_THRESHOLD,
  classColor,
  formatQ,
  formatScore,
  genesPreview,
} from './phytoFormat';

const Plot = dynamic(() => import('react-plotly.js'), {
  ssr: false,
  loading: () => <div className="flex h-[26rem] items-center justify-center text-body-sm text-muted">Loading plot…</div>,
});

const HIGHLIGHT_COLOR = '#C2410C';

interface ClickEvent {
  points?: { curveNumber: number; pointNumber: number }[];
}

/** A reference placed on the two axes of the map: its proximity rank and its gene count. */
export interface RankedPoint extends PhytoProximityPoint {
  /** 1 = the closest to the tested ingredient, N = the most opposed to it. */
  rank: number;
  significant: boolean;
}

interface Group {
  name: string;
  significant: boolean;
  color: string;
  points: RankedPoint[];
}

/** Rank every reference by score, the most similar first. Ties keep the backend's own order. */
export function rankProximityPoints(points: PhytoProximityPoint[]): RankedPoint[] {
  return [...points]
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ ...p, rank: i + 1, significant: p.q <= Q_THRESHOLD }));
}

/** Non-significant points first (drawn underneath), then one group per class in legend order. */
export function groupRankedPoints(points: RankedPoint[]): Group[] {
  const ns: RankedPoint[] = [];
  const byClass = new Map<string, RankedPoint[]>();
  for (const p of points) {
    if (!p.significant) {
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

/** The references whose name contains `query`, case- and accent-insensitively. */
export function matchReferences(points: RankedPoint[], query: string): RankedPoint[] {
  const fold = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  const q = fold(query.trim());
  if (!q) return [];
  return points.filter((p) => fold(p.reference).includes(q));
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function hoverText(p: RankedPoint, total: number): string {
  return [
    `<b>${escapeHtml(p.reference)}</b>`,
    escapeHtml(p.class),
    `rank ${p.rank} of ${total} · score ${formatScore(p.score)} · q ${formatQ(p.q)}`,
    `${p.n_genes_driving} genes · ${escapeHtml(genesPreview(p.genes, p.n_genes_driving))}`,
  ].join('<br>');
}

export const SEARCH_NO_MATCH = 'No reference of this map carries that name.';

/** Figure A: every reference by proximity rank and by the number of genes behind it. */
export default function ProximityMap({
  url,
  filename,
  resultUrl,
}: {
  url: string | undefined;
  filename: string;
  /** The result's `status_url`: a point then opens the same card as the lists. */
  resultUrl?: string;
}) {
  const { data, isLoading, error } = usePhytoProximity(url);
  const theme = useChartTheme();
  const isDemo = useIsDemoAccount();
  const [picked, setPicked] = useState<RankedPoint | null>(null);
  const [query, setQuery] = useState('');

  const ranked = useMemo(() => rankProximityPoints(data?.points ?? []), [data]);
  const groups = useMemo(() => groupRankedPoints(ranked), [ranked]);
  const found = useMemo(() => matchReferences(ranked, query), [ranked, query]);
  const total = ranked.length;

  const traces = useMemo<Data[]>(() => {
    const base: Data[] = groups.map((g) => ({
      type: 'scattergl' as const,
      mode: 'markers' as const,
      name: `${g.name} (${g.points.length})`,
      x: g.points.map((p) => p.rank),
      y: g.points.map((p) => p.n_genes_driving),
      text: g.points.map((p) => hoverText(p, total)),
      hoverinfo: 'text' as const,
      marker: {
        color: g.color,
        size: g.significant ? 8 : 5,
        opacity: g.significant ? 0.9 : 0.55,
        line: { width: 0 },
      },
    }));
    if (found.length === 0) return base;
    // The matches are drawn on top and ringed. Only a single match is named on the plot: two
    // close ranks put their labels on top of each other, so the names go to the status line.
    base.push({
      type: 'scattergl' as const,
      mode: found.length === 1 ? ('text+markers' as const) : ('markers' as const),
      name: `Search (${found.length})`,
      x: found.map((p) => p.rank),
      y: found.map((p) => p.n_genes_driving),
      text: found.map((p) => p.reference),
      textposition: 'top center' as const,
      textfont: { color: HIGHLIGHT_COLOR, size: 11 },
      hovertext: found.map((p) => hoverText(p, total)),
      hoverinfo: 'text' as const,
      marker: {
        color: 'rgba(0,0,0,0)',
        size: 16,
        line: { color: HIGHLIGHT_COLOR, width: 2 },
      },
    });
    return base;
  }, [groups, found, total]);

  const layout = useMemo<Partial<Layout>>(
    () =>
      buildPlotlyLayout(theme, {
        hovermode: 'closest',
        dragmode: 'pan',
        showlegend: true,
        legend: { orientation: 'h', y: -0.22, font: { color: theme.inkSubtle, size: 11 } },
        margin: { l: 56, r: 16, t: 12, b: 56 },
        xaxis: {
          title: { text: `Proximity rank · 1 = closest, ${total || '—'} = most opposed` },
          zeroline: false,
          rangemode: 'tozero',
        },
        yaxis: { title: { text: 'Genes behind the match' }, zeroline: false, rangemode: 'tozero' },
      }) as Partial<Layout>,
    [theme, total],
  );

  const handleClick = useCallback(
    (event: ClickEvent) => {
      const hit = event.points?.[0];
      if (!hit) return;
      // The last trace is the search ring when there is one; it indexes into `found`.
      const point =
        found.length > 0 && hit.curveNumber === groups.length
          ? found[hit.pointNumber]
          : groups[hit.curveNumber]?.points[hit.pointNumber];
      if (point) setPicked(point);
    },
    [groups, found],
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find an active by name"
            aria-label="Find an active by name on the map"
            className="w-full rounded-control border border-line bg-surface py-2 pl-9 pr-3 text-body-sm text-primary placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>
        <p className="text-caption text-muted" role="status">
          {query.trim() === ''
            ? `${total.toLocaleString('en-US')} references · click a point for its card`
            : found.length === 0
              ? SEARCH_NO_MATCH
              : found.length === 1
                ? `${found[0].reference} — rank ${found[0].rank} of ${total}, ${found[0].n_genes_driving} genes, ${found[0].significant ? 'significant' : 'not significant'}`
                : found.length <= 5
                  ? `${found.length} match: ${found.map((p) => `${p.reference} (rank ${p.rank})`).join(', ')}`
                  : `${found.length} references match — refine the name`}
        </p>
      </div>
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
      <ActiveCard
        resultUrl={resultUrl}
        reference={picked ? picked.reference : null}
        title={picked ? picked.reference : ''}
        onClose={() => setPicked(null)}
      />
    </div>
  );
}
