/**
 * How the new analysis decides which genes are DEGs, and which genes it keeps.
 *
 * - The low-count filter defaults to `min_reps: 'auto'`: a gene must reach the min count in as
 *   many samples as the smallest compared group (edgeR::filterByExpr). The old fixed 2 kept genes
 *   carried by two samples only.
 * - With "All three methods", DESeq2 decides; edgeR and limma (and their Stouffer combination)
 *   only show concordance. The control no longer advertises Stouffer as the recommended choice.
 */
import { fireEvent, render, screen } from '@testing-library/react';

import { Deseq2Fields } from '@/components/new-analysis/MethodFields';
import { DEFAULT_DESEQ2_PARAMS } from '@/components/new-analysis/methodDefaults';

function renderFields(onChange = jest.fn()) {
  render(<Deseq2Fields params={DEFAULT_DESEQ2_PARAMS} onChange={onChange} />);
  return onChange;
}

describe('method defaults', () => {
  it('filters low counts on the smallest compared group', () => {
    expect(DEFAULT_DESEQ2_PARAMS.min_reps).toBe('auto');
  });
});

describe('DESeq2 settings', () => {
  it('lets the user switch the sample requirement between auto and a fixed number', () => {
    const onChange = renderFields();
    const select = screen.getByDisplayValue('Auto (recommended)');

    fireEvent.change(select, { target: { value: '3' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ min_reps: 3 }));

    fireEvent.change(select, { target: { value: 'auto' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ min_reps: 'auto' }));
  });

  it('offers the design formula, and hides it when the design is the user\'s own', () => {
    const { unmount } = render(<Deseq2Fields params={DEFAULT_DESEQ2_PARAMS} onChange={jest.fn()} />);
    expect(screen.getByText('Design formula')).toBeInTheDocument();
    unmount();

    render(<Deseq2Fields params={DEFAULT_DESEQ2_PARAMS} onChange={jest.fn()} hideDesign />);
    expect(screen.queryByText('Design formula')).not.toBeInTheDocument();
    // The other settings stay.
    expect(screen.getByText('FDR threshold (p-adj)')).toBeInTheDocument();
    expect(screen.getByText('DEA method')).toBeInTheDocument();
  });

  it('presents DESeq2 as the method that decides', () => {
    renderFields();
    expect(screen.getByDisplayValue(/DESeq2 decides/)).toBeInTheDocument();
    expect(screen.queryByText(/All \+ Stouffer/)).not.toBeInTheDocument();
  });
});
