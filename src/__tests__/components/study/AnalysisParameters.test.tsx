/**
 * Les paramètres d'une analyse et « Re-run with new parameters » : le lien mène droit à la
 * nouvelle analyse (`/new`), l'étude pré-choisie et l'analyse d'origine dans `?rerun=` — sans
 * passer par l'ancienne adresse `/setup`, qui n'est plus qu'une redirection.
 */
import { render, screen, within } from '@testing-library/react';
import AnalysisParameters from '@/components/study/AnalysisParameters';
import {
  SelfServiceAnalysisStatus,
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
      'rin — Adjusted',
    ]);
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

  it('lists the contrasts that were skipped, by label, with the reason', () => {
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
      'expo vs ctrl at T48 — No sample in ctrl at T48.',
      // No label: the name stands in.
      'late_vs_early — Not estimable with this design.',
    ]);
  });

  it('shows no skipped-contrasts list when none was skipped', () => {
    render(<AnalysisParameters analysis={designAnalysis(DESIGN, [])} />);
    expect(screen.queryByText('Skipped contrasts')).toBeNull();
    render(<AnalysisParameters analysis={designAnalysis(DESIGN)} />);
    expect(screen.queryByText('Skipped contrasts')).toBeNull();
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
