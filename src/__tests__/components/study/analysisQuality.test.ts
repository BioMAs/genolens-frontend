/**
 * What a multi-factor analysis leaves behind that the study pages read: the cell of each sample,
 * recorded by the backend on the VST matrix of the analysis.
 */
import { patternsMatrixOf, sampleCellsOf } from '@/components/study/analysisQuality';
import { DatasetStatus, DatasetType, type Dataset, type SelfServiceAnalysis } from '@/types';

const CELLS = { s1: 'ctrl · T0', s2: 'expo · T0' };
const DESIGN = { version: 1, factors: [], contrasts: [] };

function vst(id: string, metadata: Record<string, unknown>): Dataset {
  return {
    id,
    project_id: 'p1',
    name: id,
    type: DatasetType.MATRIX,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    dataset_metadata: metadata,
  };
}

function analysis(overrides: Partial<SelfServiceAnalysis> = {}): SelfServiceAnalysis {
  return {
    id: 'a1',
    project_id: 'p1',
    name: 'Run',
    params: { design_spec: DESIGN },
    intermediate_dataset_ids: { vst: 'vst-1' },
    ...overrides,
  } as unknown as SelfServiceAnalysis;
}

describe('sampleCellsOf', () => {
  it('reads sample_cells from the VST matrix the analysis names', () => {
    const datasets = [
      vst('other', { source: 'vst', analysis_id: 'a2', sample_cells: { x: 'elsewhere' } }),
      vst('vst-1', { source: 'vst', analysis_id: 'a1', sample_cells: CELLS }),
    ];

    expect(sampleCellsOf(analysis(), datasets)).toEqual(CELLS);
  });

  it('finds the VST matrix by its metadata when the analysis names none', () => {
    const datasets = [vst('v', { source: 'vst', analysis_id: 'a1', sample_cells: CELLS })];

    expect(sampleCellsOf(analysis({ intermediate_dataset_ids: {} }), datasets)).toEqual(CELLS);
  });

  it('is null for an analysis that has no design_spec, whatever its VST carries', () => {
    const datasets = [vst('vst-1', { source: 'vst', analysis_id: 'a1', sample_cells: CELLS })];

    expect(sampleCellsOf(analysis({ params: { design_spec: null } } as never), datasets)).toBeNull();
    expect(sampleCellsOf(analysis({ params: {} } as never), datasets)).toBeNull();
    expect(sampleCellsOf(analysis({ params: undefined } as never), datasets)).toBeNull();
  });

  it('is null when the VST has no usable sample_cells', () => {
    expect(sampleCellsOf(analysis(), [])).toBeNull();
    expect(sampleCellsOf(analysis(), [vst('vst-1', { source: 'vst' })])).toBeNull();
    expect(sampleCellsOf(analysis(), [vst('vst-1', { sample_cells: {} })])).toBeNull();
    expect(sampleCellsOf(analysis(), [vst('vst-1', { sample_cells: ['s1'] })])).toBeNull();
    expect(sampleCellsOf(analysis(), [vst('vst-1', { sample_cells: { s1: 3 } })])).toBeNull();
  });
});

describe('patternsMatrixOf', () => {
  const counts = { ...vst('counts', {}), name: 'counts.tsv' };
  const withMatrix = (overrides: Partial<SelfServiceAnalysis> = {}) =>
    analysis({ matrix_dataset_id: 'counts', ...overrides });

  it('runs DEG patterns on the VST of the analysis, not on its raw counts', () => {
    const datasets = [counts, vst('vst-1', { source: 'vst', analysis_id: 'a1' })];
    expect(patternsMatrixOf(withMatrix(), datasets)?.id).toBe('vst-1');
  });

  it('falls back to the expression matrix while the VST is not ready', () => {
    const processing = { ...vst('vst-1', { source: 'vst' }), status: DatasetStatus.PROCESSING };
    expect(patternsMatrixOf(withMatrix(), [counts, processing])?.id).toBe('counts');
  });

  it('falls back to the expression matrix of an analysis that left no VST', () => {
    expect(patternsMatrixOf(withMatrix({ intermediate_dataset_ids: {} }), [counts])?.id).toBe('counts');
  });

  it('is undefined with neither', () => {
    expect(
      patternsMatrixOf(analysis({ matrix_dataset_id: null, intermediate_dataset_ids: {} }), [])
    ).toBeUndefined();
  });
});
