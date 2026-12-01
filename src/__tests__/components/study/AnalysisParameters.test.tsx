/**
 * Les paramètres d'une analyse et « Re-run with new parameters » : le lien mène droit à la
 * nouvelle analyse (`/new`), l'étude pré-choisie et l'analyse d'origine dans `?rerun=` — sans
 * passer par l'ancienne adresse `/setup`, qui n'est plus qu'une redirection.
 */
import { render, screen, within } from '@testing-library/react';
import AnalysisParameters from '@/components/study/AnalysisParameters';
import {
  DatasetStatus,
  DatasetType,
  SelfServiceAnalysisStatus,
  type Dataset,
  type DesignSpec,
  type SelfServiceAnalysis,
} from '@/types';

function analysisOf(id: string, projectId: string): SelfServiceAnalysis {
  return {
    id,
    project_id: projectId,
    name: 'First run',
    data_type: 'transcriptomics',
    status: SelfServiceAnalysisStatus.DONE,
    matrix_dataset_id: null,
    samples_dataset_id: null,
    comparisons_dataset_id: null,
    params: {} as SelfServiceAnalysis['params'],
    result_dataset_ids: [],
    intermediate_dataset_ids: {},
    celery_task_id: null,
    current_step: null,
    progress_log: [],
    error_message: null,
    user_id: 'u1',
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  };
}

describe('AnalysisParameters — Re-run with new parameters', () => {
  it('links straight to the new analysis page, with the study and the analysis to re-run', () => {
    render(<AnalysisParameters analysis={analysisOf('a1', 'p1')} />);
    expect(screen.getByRole('link', { name: /Re-run with new parameters/ })).toHaveAttribute(
      'href',
      '/new?project=p1&rerun=a1'
    );
  });

  it('encodes both values as query values', () => {
    render(<AnalysisParameters analysis={analysisOf('a&1', 'p 1')} />);
    expect(screen.getByRole('link', { name: /Re-run with new parameters/ })).toHaveAttribute(
      'href',
      '/new?project=p%201&rerun=a%261'
    );
  });
});

/** An analysis run from a multi-factor design (`params.design_spec`), as the API returns it. */
const DESIGN: DesignSpec = {
  version: 1,
  factors: [
    { column: 'treatment', role: 'studied', reference: 'ctrl' },
    { column: 'time', role: 'studied', reference: 'T0' },
    { column: 'donor', role: 'pairing' },
    { column: 'rin', role: 'covariate', type: 'numeric' },
  ],
  contrasts: [
    {
      name: 'expo_vs_ctrl_at_T6',
      kind: 'pairwise',
      test: { treatment: 'expo', time: 'T6' },
      reference: { treatment: 'ctrl', time: 'T6' },
    },
    {
      name: 'expo_vs_ctrl_at_T24',
      kind: 'pairwise',
      test: { treatment: 'expo', time: 'T24' },
      reference: { treatment: 'ctrl', time: 'T24' },
    },
  ],
};

function designAnalysis(
  designSpec: DesignSpec,
  skipped?: { name: string; label: string; skip_reason: string; skip_message: string }[]
): SelfServiceAnalysis {
  const base = analysisOf('a1', 'p1');
  return {
    ...base,
    params: {
      de_method: 'deseq2',
      design: 'auto',
      design_spec: designSpec,
    } as SelfServiceAnalysis['params'],
    intermediate_dataset_ids: skipped
      ? ({ skipped_contrasts: skipped } as SelfServiceAnalysis['intermediate_dataset_ids'])
      : {},
  };
}

describe('AnalysisParameters — a multi-factor design', () => {
  it('lists every factor with the role it plays', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    const block = screen.getByRole('region', { name: 'Design' });
    const items = within(block)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual([
      'treatment — Studied (ref: ctrl)',
      'time — Studied (ref: T0)',
      'donor — Pairing',
      'rin — Adjusted (numeric)',
    ]);
  });

  it('reads a categorical adjustment as plain "Adjusted"', () => {
    const spec: DesignSpec = {
      ...DESIGN,
      factors: [
        { column: 'treatment', role: 'studied', reference: 'ctrl' },
        { column: 'site', role: 'covariate', type: 'categorical' },
        { column: 'batch', role: 'covariate' },
      ],
    };
    render(<AnalysisParameters analysis={designAnalysis(spec)} />);
    const items = within(screen.getByRole('region', { name: 'Design' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual(['treatment — Studied (ref: ctrl)', 'site — Adjusted', 'batch — Adjusted']);
  });

  it('says a studied factor with no recorded reference without inventing one', () => {
    const spec: DesignSpec = { ...DESIGN, factors: [{ column: 'dose', role: 'studied' }] };
    render(<AnalysisParameters analysis={designAnalysis(spec)} />);
    expect(screen.getByText('dose — Studied')).toBeInTheDocument();
  });

  it('counts the contrasts', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    expect(within(screen.getByRole('region', { name: 'Design' })).getByText('2 contrasts')).toBeInTheDocument();
  });

  it('counts one contrast in the singular', () => {
    const spec: DesignSpec = { ...DESIGN, contrasts: DESIGN.contrasts.slice(0, 1) };
    render(<AnalysisParameters analysis={designAnalysis(spec)} />);
    expect(screen.getByText('1 contrast')).toBeInTheDocument();
  });

  it('has no design-formula row, which would only read the raw `auto`', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    expect(screen.queryByText('Design formula')).toBeNull();
    expect(screen.queryByText('auto')).toBeNull();
  });

  it('keeps the other parameters and the re-run link', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    expect(screen.getByText('DEA method')).toBeInTheDocument();
    expect(screen.getByText('FDR threshold')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Re-run with new parameters/ })).toBeInTheDocument();
  });

  it('lists the contrasts that were skipped with the reason the server gave, which names them', () => {
    render(
      <AnalysisParameters
        analysis={designAnalysis(DESIGN, [
          {
            name: 'expo_vs_ctrl_at_T48',
            label: 'expo vs ctrl at T48',
            skip_reason: 'empty_cell',
            skip_message: 'No sample in ctrl at T48.',
          },
          {
            name: 'late_vs_early',
            label: '',
            skip_reason: 'not_estimable',
            skip_message: 'Not estimable with this design.',
          },
        ])}
      />
    );
    const skipped = within(screen.getByRole('region', { name: 'Design' })).getByRole('list', {
      name: 'Skipped contrasts',
    });
    expect(within(skipped).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      // The message already names the contrast: nothing is put in front of it.
      'No sample in ctrl at T48.',
      'Not estimable with this design.',
    ]);
  });

  it('says how many contrasts ran when some did not', () => {
    render(
      <AnalysisParameters
        analysis={designAnalysis({ ...DESIGN, contrasts: [...DESIGN.contrasts, DESIGN.contrasts[0]] }, [
          {
            name: 'late_vs_early',
            label: '',
            skip_reason: 'not_estimable',
            skip_message: 'Not estimable with this design.',
          },
        ])}
      />
    );
    const block = screen.getByRole('region', { name: 'Design' });
    expect(within(block).getByText('3 contrasts, 1 not run')).toBeInTheDocument();
    expect(within(block).queryByText('3 contrasts')).not.toBeInTheDocument();
  });

  it('keeps a plain count when every contrast ran', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN, [])} />);
    expect(screen.getByText('2 contrasts')).toBeInTheDocument();
  });

  it('falls back on the label, then the name, for a skipped contrast with no message', () => {
    render(
      <AnalysisParameters
        analysis={designAnalysis(DESIGN, [
          { name: 'a_vs_b', label: 'a vs b', skip_reason: 'empty_cell', skip_message: '' },
          { name: 'c_vs_d', label: '', skip_reason: 'empty_cell', skip_message: '' },
        ])}
      />
    );
    const skipped = screen.getByRole('list', { name: 'Skipped contrasts' });
    expect(within(skipped).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'a vs b',
      'c_vs_d',
    ]);
  });

  it('shows no skipped-contrasts list when none was skipped', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN, [])} />);
    expect(screen.queryByText('Skipped contrasts')).toBeNull();
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    expect(screen.queryByText('Skipped contrasts')).toBeNull();
  });
});

/** A DEG dataset of the analysis, with what the pipeline recorded about its model. */
function degDataset(metadata: Record<string, unknown>): Dataset {
  return {
    id: 'deg-1',
    project_id: 'p1',
    name: 'DEG',
    type: DatasetType.DEG,
    status: DatasetStatus.READY,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    dataset_metadata: { analysis_id: 'a1', ...metadata },
  };
}

describe('AnalysisParameters — the model of a multi-factor design', () => {
  const modelLine = () =>
    within(screen.getByRole('region', { name: 'Design' })).queryByText(/^Model:/);

  it('prints the formula and the residual df the run recorded', () => {
    render(
      <AnalysisParameters
        analysis={designAnalysis(DESIGN)}
        degDatasets={[degDataset({ design_used: '~ donor + rin + treatment × time', residual_df: 11 })]}
      />
    );
    expect(modelLine()).toHaveTextContent('Model: ~ donor + rin + treatment × time · 11 residual df');
  });

  it('prefers what the run recorded to what the design would give', () => {
    render(
      <AnalysisParameters
        analysis={designAnalysis(DESIGN)}
        degDatasets={[degDataset({ design_used: '~ donor + treatment × time', residual_df: 7 })]}
      />
    );
    // The server dropped `rin`, which added nothing: its word stands.
    expect(modelLine()).toHaveTextContent('Model: ~ donor + treatment × time · 7 residual df');
  });

  it('builds the formula from the design when the datasets recorded none, without a residual df', () => {
    render(
      <AnalysisParameters
        analysis={designAnalysis(DESIGN)}
        degDatasets={[degDataset({ comparison_name: 'expo_vs_ctrl_at_T6' })]}
      />
    );
    expect(modelLine()).toHaveTextContent(/^Model: ~ donor \+ rin \+ treatment × time$/);
    expect(screen.queryByText(/residual df/)).toBeNull();
  });

  it('builds it from the design while the datasets are not there yet', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    expect(modelLine()).toHaveTextContent(/^Model: ~ donor \+ rin \+ treatment × time$/);
  });

  it('prints no model for a design with no studied factor', () => {
    const spec: DesignSpec = { ...DESIGN, factors: [{ column: 'donor', role: 'pairing' }] };
    render(<AnalysisParameters analysis={designAnalysis(spec)} />);
    expect(modelLine()).toBeNull();
  });

  it('prints no model line outside a design', () => {
    render(
      <AnalysisParameters
        analysis={analysisOf('a1', 'p1')}
        degDatasets={[degDataset({ design_used: '~ condition', residual_df: 4 })]}
      />
    );
    expect(screen.queryByText(/^Model:/)).toBeNull();
  });
});

describe('AnalysisParameters — a single-factor analysis', () => {
  it('has no Design block and still prints the design formula', () => {
    render(<AnalysisParameters analysis={analysisOf('a1', 'p1')} />);
    expect(screen.queryByRole('region', { name: 'Design' })).toBeNull();
    expect(screen.getByText('Design formula')).toBeInTheDocument();
    expect(screen.getByText('auto')).toBeInTheDocument();
  });

  it('prints a null design_spec like no design at all', () => {
    const analysis = analysisOf('a1', 'p1');
    analysis.params = { design_spec: null } as SelfServiceAnalysis['params'];
    render(<AnalysisParameters analysis={analysis} />);
    expect(screen.queryByRole('region', { name: 'Design' })).toBeNull();
    expect(screen.getByText('Design formula')).toBeInTheDocument();
  });
});
