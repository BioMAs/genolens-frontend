'use client';

import { useMemo } from 'react';
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
  ZAxis,
} from 'recharts';
import { Download, GitCompareArrows } from 'lucide-react';
import type { ComparisonRef } from '@/components/MultiComparisonVenn';
import { useContrastScatter, type Quadrant, type ScatterPoint } from '@/hooks/useContrastScatter';
import type { VolcanoThresholds } from '@/utils/volcano';
import { CHART_AXIS, CHART_GRID } from '@/components/charts/rechartsDefaults';
import { CHART_VARS } from '@/utils/chartTheme';
import { useChartPalette } from '@/utils/chartTheme';
import type { Palette } from '@/utils/chartPalettes';

interface ContrastScatterProps {
  /** La comparaison de l'axe x, et celle de l'axe y : la page Comparer les choisit. */
  first: ComparisonRef;
  second: ComparisonRef;
  /**
   * Les seuils de l'étude (`useStudyThresholds`), auxquels les gènes sont classés. Le nuage ne les
   * règle plus : ils se règlent une fois par étude, dans la lecture d'une comparaison.
   */
  thresholds: VolcanoThresholds;
}

/**
 * `slot` indexe la palette categorielle ; -1 designe le non-significatif,
 * qui doit RECULER et ne participe donc pas a la serie.
 *
 * Les couleurs etaient declarees ici en dur, donc figees sur le theme clair :
 * `ns` valait #cbd5e1, soit un gris tres clair qui, sur fond sombre, rendait
 * le non-significatif plus visible que le reste.
 */
const quadrantColor = (q: Quadrant, palette: Palette) =>
  QUADRANT_META[q].slot < 0 ? palette.ns : palette.categorical[QUADRANT_META[q].slot];

const QUADRANT_META: Record<Quadrant, { label: string; slot: number }> = {
  // Les couleurs viennent de la palette au rendu : declarees ici en dur,
  // elles restaient celles du theme clair sur fond sombre.
  // Les mots sont ceux des cinq chiffres de la page Comparer : « Only in the first » est le groupe
  // `specific_a`, « Opposite directions » le groupe `discordant`. Chacun nomme un seul compte :
  // ceux d'`only_a` / `only_b` (gènes que l'autre comparaison n'a pas testés) s'écrivent « Not
  // tested in the … » dans le bas de la carte de corrélation.
  concordant: { label: 'Same direction', slot: 0 },
  discordant: { label: 'Opposite directions', slot: 1 },
  specific_a: { label: 'Only in the first', slot: 2 },
  specific_b: { label: 'Only in the second', slot: 3 },
  ns: { label: 'Not significant', slot: -1 },
};

// Cap the number of rendered points for SVG performance. Interesting points
// (discordant / specific) are always kept; the concordant + NS bulk is sampled.
const MAX_RENDER = 5000;

function fmt(n: number | null | undefined, digits = 3): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  if (n !== 0 && Math.abs(n) < 1e-3) return n.toExponential(2);
  return n.toFixed(digits);
}

export default function ContrastScatter({ first, second, thresholds }: ContrastScatterProps) {
  const palette = useChartPalette();
  // La même requête que celle des cinq chiffres de la page : une seule entrée de cache.
  const { loading, result, error } = useContrastScatter(first, second, thresholds);

  // Group points by quadrant, downsampling the bulk for rendering.
  const seriesByQuadrant = useMemo(() => {
    if (!result) return null;
    const groups: Record<Quadrant, ScatterPoint[]> = {
      concordant: [], discordant: [], specific_a: [], specific_b: [], ns: [],
    };
    for (const p of result.points) groups[p.quadrant].push(p);

    // Always keep discordant + specific; sample concordant + ns to fit MAX_RENDER.
    const keepAll = [...groups.discordant, ...groups.specific_a, ...groups.specific_b];
    const bulk = [...groups.concordant, ...groups.ns];
    const budget = Math.max(0, MAX_RENDER - keepAll.length);
    let sampledBulk = bulk;
    let downsampled = false;
    if (bulk.length > budget && budget > 0) {
      const step = Math.ceil(bulk.length / budget);
      sampledBulk = bulk.filter((_, i) => i % step === 0);
      downsampled = true;
    }
    const kept = new Set([...keepAll, ...sampledBulk]);
    const rendered: Record<Quadrant, ScatterPoint[]> = {
      concordant: [], discordant: [], specific_a: [], specific_b: [], ns: [],
    };
    for (const q of Object.keys(groups) as Quadrant[]) {
      rendered[q] = groups[q].filter((p) => kept.has(p));
    }
    return { rendered, downsampled };
  }, [result]);

  const axisDomain = useMemo(() => {
    if (!result) return undefined;
    let max = 1;
    for (const p of result.points) {
      max = Math.max(max, Math.abs(p.logfc_a), Math.abs(p.logfc_b));
    }
    const bound = Math.ceil(max);
    return [-bound, bound] as [number, number];
  }, [result]);

  // Discordant + specific genes, sorted by combined significance, for the table.
  const notableGenes = useMemo(() => {
    if (!result) return [];
    return result.points
      .filter((p) => p.quadrant === 'discordant' || p.quadrant === 'specific_a' || p.quadrant === 'specific_b')
      .sort((x, y) => {
        const sx = (x.padj_a ?? 1) + (x.padj_b ?? 1);
        const sy = (y.padj_a ?? 1) + (y.padj_b ?? 1);
        return sx - sy;
      });
  }, [result]);

  const exportCSV = () => {
    if (!result) return;
    const header = ['gene', 'gene_id', 'logfc_a', 'logfc_b', 'padj_a', 'padj_b', 'quadrant'];
    const rows = result.points.map((p) =>
      [p.gene, p.gene_id, p.logfc_a, p.logfc_b, p.padj_a ?? '', p.padj_b ?? '', p.quadrant].join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `contrast_scatter_${result.comparison_a.label}_vs_${result.comparison_b.label}.csv`
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-surface rounded-control p-6">
        <div className="flex items-center gap-2 mb-1">
          <GitCompareArrows className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-bold text-primary">Contrast comparison (log2FC vs log2FC)</h2>
        </div>
        <p className="text-sm text-secondary">
          Compares the two comparisons gene by gene. Genes are classified as same direction,
          opposite directions, or only in one comparison, at the study thresholds shown at the top
          of the page.
        </p>
        {loading && (
          <p className="mt-4 text-sm text-secondary" role="status">
            Computing…
          </p>
        )}
        {error && (
          <div className="mt-4 p-3 bg-danger-soft border border-danger/30 rounded-sm text-danger-ink text-sm">
            {error}
          </div>
        )}
      </div>

      {/* Results */}
      {result && seriesByQuadrant && (
        <>
          {/* Correlation. Les comptes par groupe sont les cinq chiffres de la page et la légende. */}
          <div className="bg-surface rounded-control p-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-primary">{fmt(result.correlation.pearson_r)}</div>
                <div className="text-xs text-secondary">Pearson r (n={result.correlation.n})</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-primary">{fmt(result.correlation.spearman_r)}</div>
                <div className="text-xs text-secondary">Spearman ρ</div>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-subtle text-xs text-secondary flex flex-wrap gap-x-6 gap-y-1">
              <span>Shared genes: <strong>{result.counts.shared}</strong></span>
              {/* Un autre compte que « Only in the first » : les gènes que l'autre comparaison n'a pas
                  testés, significatifs ou non. Ils ne reprennent pas ce nom. */}
              <span>Not tested in the second: <strong>{result.counts.only_a}</strong></span>
              <span>Not tested in the first: <strong>{result.counts.only_b}</strong></span>
            </div>
          </div>

          {/* Scatter */}
          <div className="bg-surface rounded-control p-6">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-semibold text-primary">log2FC scatter</h3>
              <button
                onClick={exportCSV}
                className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-primary"
              >
                <Download className="h-4 w-4" /> Export all genes (.csv)
              </button>
            </div>
            {seriesByQuadrant.downsampled && (
              <p className="text-xs text-warning-ink mb-2">
                Plot downsampled to ~{MAX_RENDER.toLocaleString()} points for performance (every
                gene in opposite directions or only in one comparison is shown; CSV export contains
                every gene).
              </p>
            )}
            <ResponsiveContainer width="100%" height={480}>
              <ScatterChart margin={{ top: 10, right: 20, bottom: 40, left: 10 }}>
                <CartesianGrid {...CHART_GRID} />
                <XAxis
                  type="number" dataKey="logfc_a" domain={axisDomain} allowDataOverflow
                  {...CHART_AXIS}
                  label={{ value: `log2FC — ${result.comparison_a.label}`, position: 'bottom', offset: 10, fontSize: 12 }}
                />
                <YAxis
                  type="number" dataKey="logfc_b" domain={axisDomain} allowDataOverflow
                  {...CHART_AXIS}
                  label={{ value: `log2FC — ${result.comparison_b.label}`, angle: -90, position: 'left', offset: -5, fontSize: 12 }}
                />
                <ZAxis range={[16, 16]} />
                <ReferenceLine x={0} stroke={CHART_VARS.axis} />
                <ReferenceLine y={0} stroke={CHART_VARS.axis} />
                <ReferenceLine
                  segment={axisDomain ? [{ x: axisDomain[0], y: axisDomain[0] }, { x: axisDomain[1], y: axisDomain[1] }] : undefined}
                  stroke={CHART_VARS.axis} strokeDasharray="4 4"
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const p = payload[0].payload as ScatterPoint;
                    return (
                      <div className="bg-surface rounded-sm shadow px-3 py-2 text-xs">
                        <div className="font-semibold text-primary">{p.gene}</div>
                        <div>{result.comparison_a.label}: log2FC {fmt(p.logfc_a, 2)}, padj {fmt(p.padj_a)}</div>
                        <div>{result.comparison_b.label}: log2FC {fmt(p.logfc_b, 2)}, padj {fmt(p.padj_b)}</div>
                        <div className="mt-1" style={{ color: quadrantColor(p.quadrant, palette) }}>
                          {QUADRANT_META[p.quadrant].label}
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend verticalAlign="top" height={30} />
                {(Object.keys(QUADRANT_META) as Quadrant[]).map((q) => (
                  <Scatter
                    key={q}
                    name={`${QUADRANT_META[q].label} (${result.counts[q]})`}
                    data={seriesByQuadrant.rendered[q]}
                    fill={quadrantColor(q, palette)}
                    fillOpacity={q === 'ns' || q === 'concordant' ? 0.5 : 0.9}
                    isAnimationActive={false}
                  />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          {/* Notable genes table */}
          {notableGenes.length > 0 && (
            <div className="bg-surface rounded-control p-6">
              <h3 className="text-lg font-semibold text-primary mb-3">
                Genes that differ between the two comparisons ({notableGenes.length})
              </h3>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="data-table">
                  <thead className="sticky top-0 bg-surface-2">
                    <tr className="text-left text-secondary">
                      <th>Gene</th>
                      <th>log2FC first</th>
                      <th>log2FC second</th>
                      <th>padj first</th>
                      <th>padj second</th>
                      <th>Class</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notableGenes.slice(0, 500).map((p) => (
                      <tr key={p.gene_id} className="border-t border-subtle">
                        <td className="font-medium">{p.gene}</td>
                        <td>{fmt(p.logfc_a, 2)}</td>
                        <td>{fmt(p.logfc_b, 2)}</td>
                        <td>{fmt(p.padj_a)}</td>
                        <td>{fmt(p.padj_b)}</td>
                        <td  style={{ color: quadrantColor(p.quadrant, palette) }}>
                          {QUADRANT_META[p.quadrant].label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {notableGenes.length > 500 && (
                <p className="mt-2 text-xs text-secondary">
                  Showing top 500 by significance. Export CSV for the full list.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
