import { render, screen } from '@testing-library/react';
import React from 'react';

import SignatureFilters from '@/components/tools/dd/SignatureFilters';
import type { DdReplicatesSource, DdSignaturePreview } from '@/types/drugDiscovery';

function preview(source: DdReplicatesSource): DdSignaturePreview {
  return {
    dataset_id: 'd1',
    comparison_name: 'expo_vs_ctrl_at_T6',
    conditions: [
      {
        name: 'expo_vs_ctrl_at_T6',
        direction: 'UP',
        n_genes: 120,
        n_available: 120,
        truncated: false,
        replicates: 3,
        replicates_source: source,
      },
    ],
    needs_replicates: false,
    species: 'Homo sapiens',
    warnings: [],
  };
}

function renderWith(source: DdReplicatesSource) {
  return render(
    <SignatureFilters
      filters={{ padjMax: 0.05, logfcMin: 1, directions: 'both', maxGenesPerCondition: 500, seed: 1 }}
      onChange={jest.fn()}
      preview={preview(source)}
      isLoading={false}
      replicates={{ expo_vs_ctrl_at_T6: 3 }}
      onReplicatesChange={jest.fn()}
      disabled={false}
    />,
  );
}

describe('SignatureFilters replicates source', () => {
  it('says in plain English when the replicate counts come from the analysis contrast', () => {
    renderWith('analysis_contrast');
    expect(screen.getByText('from the analysis contrast')).toBeInTheDocument();
  });

  it('keeps the existing wording for the samplesheet source', () => {
    renderWith('analysis_samplesheet');
    expect(
      screen.getByText('from the analysis samplesheet (QC-removed samples excluded)'),
    ).toBeInTheDocument();
  });
});
