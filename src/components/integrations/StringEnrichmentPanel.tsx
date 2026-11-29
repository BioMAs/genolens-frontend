/**
 * Functional enrichment of a gene list through STRING's annotation API.
 *
 * Extracted verbatim from `ExternalIntegrationsPanel`, which held it beside the PPI network in
 * a sub-tab. The two answer different questions and now live on different screens: the network
 * is evidence in Understand, this is a database lookup in Tools.
 *
 * A correction to what the split was described as, while we are here: that panel did **two**
 * jobs, not three. Its GEO search tab existed but was never listed in the tab array, so it was
 * unreachable — and duplicated `new-analysis/GeoImportPanel`, which does the same thing on
 * `useGeoSearch` and is actually mounted. It went with the panel rather than being carried over.
 */
'use client';

import { useState, useCallback } from 'react';
import { Download, FlaskConical, RefreshCw } from 'lucide-react';
import api from '@/utils/api';
import { useChartPalette } from '@/utils/chartTheme';
import { cn } from '@/lib/cn';

interface StringEnrichment {
  category: string;
  term: string;
  description: string;
  number_of_genes: number;
  number_of_genes_in_background: number;
  p_value: number;
  fdr: number;
  matching_genes: string;
}

interface ApiError {
  response?: {
    data?: {
      detail?: string;
    };
  };
}

const SPECIES_OPTIONS = [
  { label: 'Homo sapiens (human)', value: 9606 },
  { label: 'Mus musculus (mouse)', value: 10090 },
  { label: 'Rattus norvegicus (rat)', value: 10116 },
  { label: 'Danio rerio (zebrafish)', value: 7955 },
  { label: 'Drosophila melanogaster', value: 7227 },
  { label: 'C. elegans', value: 6239 },
  { label: 'Saccharomyces cerevisiae', value: 4932 },
];

/**
 * La base de donnees d'origine est une CATEGORIE. Elle etait peinte par six
 * couples de classes Tailwind brutes, et la migration des couleurs de statut a
 * laisse la table mi-statut mi-brute : « Biological Process » en SUCCES,
 * « KEGG » en AVERTISSEMENT. Ni l'un ni l'autre n'est un statut.
 *
 * L'ordre de declaration est l'index dans la palette mesuree : il porte donc la
 * separation, et ne doit pas etre reordonne a la legere.
 */
const ENRICH_CATEGORIES: Record<string, string> = {
  Process: 'Biological Process',
  Function: 'Molecular Function',
  Component: 'Cellular Component',
  KEGG: 'KEGG',
  Reactome: 'Reactome',
  WikiPathways: 'WikiPathways',
};
const CATEGORY_ORDER = Object.keys(ENRICH_CATEGORIES);

function fmtPval(v: number): string {
  if (v < 0.0001) return v.toExponential(2);
  return v.toFixed(4);
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function getApiErrorMessage(error: unknown, fallback: string): string {
  return (error as ApiError).response?.data?.detail || fallback;
}

function Stat({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="text-center">
      <p className={cn('text-heading', color)}>{value}</p>
      <p className="text-caption text-secondary">{label}</p>
    </div>
  );
}

export default function StringEnrichmentPanel({
  initialGenes = '',
}: {
  initialGenes?: string;
}) {
  const palette = useChartPalette();
  /** La couleur ne porte plus le libelle : une pastille suffit, et elle tient
   *  le plancher non-textuel de 3:1 sur les huit crans. */
  const categoryDot = (cat: string) => {
    const slot = CATEGORY_ORDER.indexOf(cat);
    return slot === -1 ? palette.ns : palette.categorical[slot % palette.categorical.length];
  };
  const [genesInput, setGenesInput] = useState(initialGenes);
  const [species, setSpecies] = useState(9606);
  const [enrichments, setEnrichments] = useState<StringEnrichment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');

  const parseGenes = useCallback(
    () => genesInput.split(/[\n,;\s]+/).map((g) => g.trim()).filter(Boolean),
    [genesInput],
  );

  const run = useCallback(async () => {
    const genes = parseGenes();
    if (!genes.length) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post('/integrations/string/enrichment', {
        gene_symbols: genes,
        species,
      });
      setEnrichments(data.enrichments || []);
    } catch (e: unknown) {
      setError(getApiErrorMessage(e, 'STRING enrichment error'));
    } finally {
      setLoading(false);
    }
  }, [parseGenes, species]);

  const visible = enrichments.filter((e) => {
    const matchText = !filter || e.description.toLowerCase().includes(filter.toLowerCase()) || e.term.toLowerCase().includes(filter.toLowerCase());
    const matchCat = !catFilter || e.category === catFilter;
    return matchText && matchCat;
  });

  const allCats = [...new Set(enrichments.map((e) => e.category))];

  const exportCSV = () => {
    const header = 'Category,Term,Description,Genes,Background,P-value,FDR,Matching Genes';
    const rows = visible.map((e) =>
      [e.category, e.term, `"${e.description}"`, e.number_of_genes, e.number_of_genes_in_background,
       e.p_value, e.fdr, `"${e.matching_genes}"`].join(',')
    );
    downloadFile([header, ...rows].join('\n'), 'string_enrichment.csv', 'text/csv');
  };

  return (
    <div className="space-y-4">
      {/* Input */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-body-sm font-medium text-primary mb-1">
            Gene list
          </label>
          <textarea
            value={genesInput}
            onChange={(e) => setGenesInput(e.target.value)}
            rows={5}
            placeholder="TP53&#10;BRCA1&#10;MYC"
            className="w-full px-3 py-2 text-body-sm border border-strong rounded-control bg-surface text-primary font-mono resize-y"
          />
          <p className="mt-1 text-caption text-secondary">{parseGenes().length} gene(s) · max 500</p>
        </div>
        <div>
          <label className="block text-body-sm font-medium text-primary mb-1">Organism</label>
          <select
            value={species}
            onChange={(e) => setSpecies(Number(e.target.value))}
            className="w-full px-3 py-2 text-body-sm border border-strong rounded-control bg-surface text-primary"
          >
            {SPECIES_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <p className="mt-3 text-caption text-secondary bg-accent-soft p-2 rounded-sm border border-accent-ring">
            <strong>Note:</strong> STRING uses the same biological data as GO/KEGG/Reactome
            but applies its own statistical enrichments. Complementary to local GO analysis.
          </p>
        </div>
      </div>

      <button
        onClick={run}
        disabled={loading || !parseGenes().length}
        className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-body-sm font-medium rounded-control"
      >
        {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
        {loading ? 'Analyzing…' : 'Run STRING enrichment'}
      </button>

      {error && (
        <div className="p-3 bg-danger-soft border border-danger/30 rounded-control text-body-sm text-danger-ink">
          {error}
        </div>
      )}

      {enrichments.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 items-center">
            <Stat label="Enriched terms" value={enrichments.length} color="text-accent-ink" />
            <input
              type="text"
              placeholder="Filter by term…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="flex-1 min-w-48 px-3 py-1.5 text-body-sm border border-strong rounded-control bg-surface"
            />
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 text-body-sm border border-strong rounded-control bg-surface"
            >
              <option value="">All categories</option>
              {allCats.map((c) => (
                <option key={c} value={c}>{ENRICH_CATEGORIES[c] || c}</option>
              ))}
            </select>
            <button
              onClick={exportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 text-caption font-medium bg-surface border border-strong rounded-control hover:border-accent"
            >
              <Download className="w-3 h-3" /> CSV
            </button>
          </div>

          <div className="overflow-auto max-h-96 border border-line rounded-control">
            <table className="data-table">
              <thead className="bg-surface-2 sticky top-0">
                <tr>
                  <th>Category</th>
                  <th>Description</th>
                  <th className="text-right">Genes</th>
                  <th className="text-right">P-value</th>
                  <th className="text-right">FDR</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, 200).map((e, i) => (
                  <tr key={i} className="border-t border-subtle hover:bg-hover">
                    <td>
                      <span className="inline-flex items-center gap-2 rounded-pill bg-surface-2 px-1.5 py-0.5 text-caption text-secondary">
                        <span
                          className="inline-block h-2 w-2 shrink-0 rounded-pill"
                          style={{ background: categoryDot(e.category) }}
                          aria-hidden
                        />
                        {ENRICH_CATEGORIES[e.category] || e.category}
                      </span>
                    </td>
                    <td className="max-w-xs">
                      <span title={e.description}>{e.description.length > 80 ? e.description.slice(0, 79) + '…' : e.description}</span>
                      <span className="ml-1 text-muted">· {e.term}</span>
                    </td>
                    <td className="text-right">{e.number_of_genes}</td>
                    <td className="text-right font-mono">{fmtPval(e.p_value)}</td>
                    <td className={cn(
                          'px-3 py-1.5 text-right font-mono font-semibold',
                          e.fdr < 0.05 ? 'text-success-ink' : 'text-secondary',
                        )}>
                      {fmtPval(e.fdr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length > 200 && (
            <p className="text-caption text-muted">Display limited to 200 results. Use CSV export to retrieve all.</p>
          )}
        </div>
      )}
    </div>
  );
}
