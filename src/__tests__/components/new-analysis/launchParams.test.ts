/**
 * The "Enrichment FDR threshold" is sent with the analysis.
 *
 * It used to be edited, summarised on screen and dropped: only the databases were merged into
 * the launch params, so every analysis kept its enriched terms at 0.05.
 */
import { buildLaunchParams, buildLaunchRequest } from '@/components/new-analysis/launchParams';
import {
  DEFAULT_DESEQ2_PARAMS,
  DEFAULT_ENRICHMENT,
} from '@/components/new-analysis/methodDefaults';
import type { DesignSpec } from '@/types';

describe('buildLaunchParams', () => {
  it('sends the enrichment FDR as the term cut-off', () => {
    const params = buildLaunchParams(DEFAULT_DESEQ2_PARAMS, { ...DEFAULT_ENRICHMENT, fdr: 0.01 }, 'human');
    expect(params.enrichment_fdr).toBe(0.01);
  });

  // `fdr` selects the DEGs; the enrichment cut-off must not overwrite it.
  it('keeps the DEG thresholds apart', () => {
    const params = buildLaunchParams(
      { ...DEFAULT_DESEQ2_PARAMS, fdr: 0.1 },
      { ...DEFAULT_ENRICHMENT, fdr: 0.01 },
      'human',
    );
    expect(params.fdr).toBe(0.1);
    expect(params.min_log2fc).toBe(DEFAULT_DESEQ2_PARAMS.min_log2fc);
  });

  it('still carries the databases and the species', () => {
    const params = buildLaunchParams(
      DEFAULT_DESEQ2_PARAMS,
      { databases: ['GO_BP', 'KEGG'], fdr: 0.05 },
      'mouse',
    );
    expect(params.enrichment_databases).toEqual(['GO_BP', 'KEGG']);
    expect(params.species).toBe('mouse');
  });

  it('sends the 0.05 default when the field is left alone', () => {
    expect(buildLaunchParams(DEFAULT_DESEQ2_PARAMS, DEFAULT_ENRICHMENT, 'human').enrichment_fdr).toBe(0.05);
  });

  it('sends min_reps auto with the analysis', () => {
    expect(buildLaunchParams(DEFAULT_DESEQ2_PARAMS, DEFAULT_ENRICHMENT, 'human').min_reps).toBe('auto');
  });
});

describe('buildLaunchRequest', () => {
  const request = (conditionColumn: string | null) =>
    buildLaunchRequest({
      projectId: 'p1',
      analysisName: 'KO vs WT',
      dataType: 'transcriptomics',
      matrixDatasetId: 'matrix-ds',
      samplesDatasetId: 'samples-ds',
      contrastsDatasetId: 'contrast-ds',
      designSpec: null,
      conditionColumn,
      params: { ...DEFAULT_DESEQ2_PARAMS, species: 'mouse' },
    });

  it('sends the chosen condition column in the launch params', () => {
    const payload = request('genotype_detail');
    expect(payload.params.condition_column).toBe('genotype_detail');
    // Les autres réglages ne sont pas écrasés.
    expect(payload.params.species).toBe('mouse');
    expect(payload.params.fdr).toBe(DEFAULT_DESEQ2_PARAMS.fdr);
    expect(payload.comparisons_dataset_id).toBe('contrast-ds');
  });

  it('sends a null condition column for an uploaded contrast file', () => {
    expect(request(null).params.condition_column).toBeNull();
  });
});

// ── Plan multi-facteurs ──────────────────────────────────────────────────────

const SPEC: DesignSpec = {
  version: 1,
  factors: [
    { column: 'treatment', role: 'studied', reference: 'ctrl' },
    { column: 'time', role: 'studied', reference: 'T0' },
    { column: 'donor', role: 'pairing' },
  ],
  contrasts: [
    {
      name: 'expo_vs_ctrl_at_T6',
      kind: 'pairwise',
      test: { treatment: 'expo', time: 'T6' },
      reference: { treatment: 'ctrl', time: 'T6' },
    },
  ],
};

describe('buildLaunchRequest — the single-factor modes are untouched', () => {
  const single = (conditionColumn: string | null, params: ReturnType<typeof buildLaunchParams>) =>
    buildLaunchRequest({
      projectId: 'p1',
      analysisName: 'KO vs WT',
      dataType: 'transcriptomics',
      matrixDatasetId: 'matrix-ds',
      samplesDatasetId: 'samples-ds',
      contrastsDatasetId: 'contrast-ds',
      designSpec: null,
      conditionColumn,
      params,
    });

  // The two strings below were printed by `JSON.stringify(buildLaunchRequest(...))` on the code as
  // it stood before the third mode was wired (bb371ae), for these exact inputs. Comparing the
  // serialised text pins the keys, their order and their absence: no `design_spec: undefined`.
  it('single-factor payload unchanged (built comparisons)', () => {
    const payload = single(
      'genotype',
      buildLaunchParams(DEFAULT_DESEQ2_PARAMS, { databases: ['GO_BP', 'KEGG'], fdr: 0.05 }, 'mouse'),
    );
    expect(JSON.stringify(payload)).toBe(
      '{"project_id":"p1","name":"KO vs WT","data_type":"transcriptomics","matrix_dataset_id":"matrix-ds","samples_dataset_id":"samples-ds","comparisons_dataset_id":"contrast-ds","params":{"design":"auto","fdr":0.05,"min_log2fc":0.5849625007211562,"min_reads":100000,"min_genes":500,"min_count":10,"min_reps":"auto","threads":1,"de_method":"all","enrichment_databases":["GO_BP","KEGG"],"enrichment_fdr":0.05,"species":"mouse","condition_column":"genotype"}}',
    );
  });

  it('single-factor payload unchanged (uploaded contrast file)', () => {
    const payload = single(
      null,
      buildLaunchParams(DEFAULT_DESEQ2_PARAMS, DEFAULT_ENRICHMENT, 'human'),
    );
    expect(JSON.stringify(payload)).toBe(
      '{"project_id":"p1","name":"KO vs WT","data_type":"transcriptomics","matrix_dataset_id":"matrix-ds","samples_dataset_id":"samples-ds","comparisons_dataset_id":"contrast-ds","params":{"design":"auto","fdr":0.05,"min_log2fc":0.5849625007211562,"min_reads":100000,"min_genes":500,"min_count":10,"min_reps":"auto","threads":1,"de_method":"all","enrichment_databases":null,"enrichment_fdr":0.05,"species":"human","condition_column":null}}',
    );
  });
});

describe('buildLaunchRequest — several factors', () => {
  const params = buildLaunchParams(DEFAULT_DESEQ2_PARAMS, DEFAULT_ENRICHMENT, 'human');
  const inDesignMode = (extra: { contrastsDatasetId?: string | null; conditionColumn?: string | null }) =>
    buildLaunchRequest({
      projectId: 'p1',
      analysisName: 'Design run',
      dataType: 'transcriptomics',
      matrixDatasetId: 'matrix-ds',
      samplesDatasetId: 'samples-ds',
      contrastsDatasetId: null,
      designSpec: SPEC,
      conditionColumn: null,
      params,
      ...extra,
    });

  it('design mode sends design_spec and no comparisons', () => {
    const payload = inDesignMode({});
    expect(payload.params.design_spec).toEqual(SPEC);
    expect('comparisons_dataset_id' in payload).toBe(false);
    expect('condition_column' in payload.params).toBe(false);
    // Everything else is what the single-factor modes send.
    expect(payload).toMatchObject({
      project_id: 'p1',
      name: 'Design run',
      data_type: 'transcriptomics',
      matrix_dataset_id: 'matrix-ds',
      samples_dataset_id: 'samples-ds',
      params: { fdr: DEFAULT_DESEQ2_PARAMS.fdr, species: 'human' },
    });
  });

  // A design and a contrasts dataset can both be in the page's state (the user switched modes):
  // the launch carries one of them, and the design wins.
  it('sends only the active mode', () => {
    const payload = inDesignMode({ contrastsDatasetId: 'contrast-ds', conditionColumn: 'genotype' });
    expect(payload.params.design_spec).toEqual(SPEC);
    expect('comparisons_dataset_id' in payload).toBe(false);
    expect('condition_column' in payload.params).toBe(false);
  });

  it('never sends a design_spec key in the single-factor modes', () => {
    const payload = buildLaunchRequest({
      projectId: 'p1',
      analysisName: 'KO vs WT',
      dataType: 'transcriptomics',
      matrixDatasetId: 'matrix-ds',
      samplesDatasetId: 'samples-ds',
      contrastsDatasetId: 'contrast-ds',
      designSpec: null,
      conditionColumn: 'genotype',
      params,
    });
    expect('design_spec' in payload.params).toBe(false);
  });
});
