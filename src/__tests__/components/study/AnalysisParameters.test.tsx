/**
 * Les paramètres d'une analyse et « Re-run with new parameters » : le lien mène droit à la
 * nouvelle analyse (`/new`), l'étude pré-choisie et l'analyse d'origine dans `?rerun=` — sans
 * passer par l'ancienne adresse `/setup`, qui n'est plus qu'une redirection.
 */
import { render, screen } from '@testing-library/react';
import AnalysisParameters from '@/components/study/AnalysisParameters';
import { SelfServiceAnalysisStatus, type SelfServiceAnalysis } from '@/types';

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
