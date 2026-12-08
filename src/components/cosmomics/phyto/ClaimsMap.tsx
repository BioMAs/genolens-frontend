'use client';

import { useId, useMemo } from 'react';
import dynamic from 'next/dynamic';
import type { Data, Layout } from 'plotly.js';
import { Loader2 } from 'lucide-react';
import type { PhytoClaimsMap } from '@/types/phyto';
import { usePhytoClaimsMap } from '@/hooks/usePhytoAddon';
import { useIsDemoAccount } from '@/hooks/useIsDemoAccount';
import { useChartTheme } from '@/utils/chartTheme';
import { buildPlotlyLayout, withDemoImageExport } from '@/utils/plotlyLayout';
import {
  CLASS_DRUG,
  CLASS_NATURAL,
  CLASS_ORDER,
  DISC_FILL,
  FIGURE_INK as INK,
  QUADRANT_FILL,
  classColor,
  formatQ,
  formatScore,
} from './phytoFormat';

const Plot = dynamic(() => import('react-plotly.js'), {
  ssr: false,
  loading: () => <div className="flex h-[30rem] items-center justify-center text-body-sm text-muted">Loading plot…</div>,
});

export function axisTitle(claim: string): string {
  return `${claim} claim score (against ← → supports)`;
}

/** Half-width of the symmetric axes: the farthest coordinate drawn, with a margin. */
export function symmetricLimit(map: PhytoClaimsMap): number {
  const values = [
    ...map.points.flatMap((p) => [p.x, p.y]),
    ...map.nearest_references.flatMap((p) => [p.x, p.y]),
    ...map.client_position.filter((v): v is number => v !== null),
  ].filter((v) => Number.isFinite(v));
  const max = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return max > 0 ? max * 1.1 : 1;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildTraces(map: PhytoClaimsMap, label: string, labelInk: string): Data[] {
  const byClass = new Map<string, PhytoClaimsMap['points']>();
  for (const p of map.points) {
    const list = byClass.get(p.class) ?? [];
    list.push(p);
    byClass.set(p.class, list);
  }
  // Drugs first and faintest, natural actives last, so they are drawn on top.
  const drawOrder = [CLASS_DRUG, ...CLASS_ORDER.filter((c) => c !== CLASS_DRUG && c !== CLASS_NATURAL)];
  const classes = [
    ...drawOrder.filter((c) => byClass.has(c)),
    ...Array.from(byClass.keys()).filter((c) => !CLASS_ORDER.includes(c)),
    ...(byClass.has(CLASS_NATURAL) ? [CLASS_NATURAL] : []),
  ];
  const traces: Data[] = classes.map((cls) => {
    const pts = byClass.get(cls) ?? [];
    return {
      type: 'scattergl' as const,
      mode: 'markers' as const,
      name: `${cls} (${pts.length})`,
      x: pts.map((p) => p.x),
      y: pts.map((p) => p.y),
      text: pts.map((p) => `<b>${escapeHtml(p.reference)}</b><br>${escapeHtml(p.class)}<br>q ${formatQ(p.q)}`),
      hoverinfo: 'text' as const,
      marker: { color: classColor(cls), size: 5, opacity: cls === CLASS_DRUG ? 0.25 : 0.75, line: { width: 0 } },
    };
  });

  const nearest = map.nearest_references;
  if (nearest.length) {
    traces.push({
      type: 'scatter' as const,
      mode: 'text+markers' as const,
      name: 'Nearest references',
      showlegend: false,
      x: nearest.map((p) => p.x),
      y: nearest.map((p) => p.y),
      text: nearest.map((_, i) => String(i + 1)),
      textposition: 'middle center' as const,
      textfont: { color: INK, size: 11 },
      hovertext: nearest.map(
        (p, i) => `<b>${i + 1}. ${escapeHtml(p.reference)}</b><br>${escapeHtml(p.class)}<br>q ${formatQ(p.q)}`,
      ),
      hoverinfo: 'text' as const,
      marker: {
        color: DISC_FILL,
        size: 20,
        line: { color: nearest.map((p) => classColor(p.class)), width: 2 },
      },
    });
  }

  const [cx, cy] = map.client_position;
  if (cx !== null && cy !== null) {
    traces.push({
      type: 'scatter' as const,
      mode: 'text+markers' as const,
      name: label,
      showlegend: false,
      x: [cx],
      y: [cy],
      text: [escapeHtml(label)],
      textposition: 'top right' as const,
      // The star stays black; its label follows the theme so it reads on a dark page too.
      textfont: { color: labelInk, size: 12 },
      hovertext: [`<b>${escapeHtml(label)}</b><br>x ${formatScore(cx)} · y ${formatScore(cy)}`],
      hoverinfo: 'text' as const,
      marker: { symbol: 'star', color: INK, size: 18, line: { color: DISC_FILL, width: 1 } },
    });
  }
  return traces;
}

interface Props {
  url: string | undefined;
  /** The ingredient's label on the star. */
  label: string;
  filename: string;
  claims: string[];
  claimX: string;
  claimY: string;
  onClaimsChange: (claimX: string, claimY: string) => void;
  /** Selectors off (no compute possible, or one already running). */
  selectorsDisabled?: boolean;
}

/** Figure B: the ingredient among the reference perturbations on two claim axes. */
export default function ClaimsMap({
  url,
  label,
  filename,
  claims,
  claimX,
  claimY,
  onClaimsChange,
  selectorsDisabled,
}: Props) {
  const { data, isLoading, error } = usePhytoClaimsMap(url);
  const theme = useChartTheme();
  const isDemo = useIsDemoAccount();
  const xId = useId();
  const yId = useId();

  const traces = useMemo(() => (data ? buildTraces(data, label, theme.ink) : []), [data, label, theme.ink]);
  const limit = useMemo(() => (data ? symmetricLimit(data) : 1), [data]);

  const layout = useMemo<Partial<Layout>>(() => {
    const [claimA, claimB] = data?.claims ?? [claimX, claimY];
    const axis = { zeroline: true, zerolinecolor: theme.axis, zerolinewidth: 1, range: [-limit, limit] };
    return buildPlotlyLayout(theme, {
      hovermode: 'closest',
      dragmode: 'pan',
      showlegend: true,
      legend: { orientation: 'h', y: -0.2, font: { color: theme.inkSubtle, size: 11 } },
      margin: { l: 60, r: 16, t: 12, b: 56 },
      xaxis: { ...axis, title: { text: axisTitle(claimA) } },
      yaxis: { ...axis, title: { text: axisTitle(claimB) } },
      shapes: [
        {
          type: 'rect',
          layer: 'below',
          x0: 0,
          x1: limit,
          y0: 0,
          y1: limit,
          fillcolor: QUADRANT_FILL,
          line: { width: 0 },
        },
      ],
      annotations: [
        {
          x: limit * 0.97,
          y: limit * 0.97,
          xanchor: 'right',
          yanchor: 'top',
          text: 'supports both claims',
          showarrow: false,
          font: { color: classColor(CLASS_NATURAL), size: 11 },
        },
      ],
    }) as Partial<Layout>;
  }, [data, claimX, claimY, limit, theme]);

  const selectClass =
    'h-9 rounded-control border border-line bg-surface px-2 text-body-sm text-primary disabled:opacity-60';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={xId} className="text-caption text-secondary">
            Horizontal claim
          </label>
          <select
            id={xId}
            value={claimX}
            disabled={selectorsDisabled}
            onChange={(e) => {
              if (e.target.value !== claimY) onClaimsChange(e.target.value, claimY);
            }}
            className={selectClass}
          >
            {claims.map((c) => (
              <option key={c} value={c} disabled={c === claimY}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={yId} className="text-caption text-secondary">
            Vertical claim
          </label>
          <select
            id={yId}
            value={claimY}
            disabled={selectorsDisabled}
            onChange={(e) => {
              if (e.target.value !== claimX) onClaimsChange(claimX, e.target.value);
            }}
            className={selectClass}
          >
            {claims.map((c) => (
              <option key={c} value={c} disabled={c === claimX}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-[30rem] items-center justify-center text-muted" aria-label="Loading Figure B">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : error || !data ? (
        <p className="py-10 text-center text-body-sm text-secondary">The claims map could not be loaded.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="h-[30rem] w-full" data-testid="phyto-claims-plot">
            <Plot
              data={traces}
              layout={layout}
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
          <div className="self-start">
            <p className="mb-2 text-caption font-semibold text-secondary">Nearest references</p>
            {data.nearest_references.length ? (
              <ol className="space-y-2" aria-label="Nearest references">
                {data.nearest_references.map((p, i) => (
                  <li key={`${p.reference}-${i}`} className="flex items-start gap-2 text-caption text-primary">
                    <span
                      aria-hidden
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-pill text-[11px] font-semibold"
                      style={{ background: DISC_FILL, color: INK, border: `2px solid ${classColor(p.class)}` }}
                    >
                      {i + 1}
                    </span>
                    <span>
                      <span className="sr-only">{i + 1}. </span>
                      <span className="font-medium">{p.reference}</span>
                      <span className="block text-muted">
                        {p.class} · q {formatQ(p.q)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-caption text-muted">None.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
