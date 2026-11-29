/**
 * La référence des formats de fichier de la nouvelle analyse : les exemples tabulés, les colonnes
 * que le pipeline R exige, et leur accord avec le guide `Preparing your files`
 * (`content/docs/preparing-files.md`).
 */
import { render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';

import FileFormatReference from '@/components/new-analysis/FileFormatReference';
import { FORMAT_EXAMPLES } from '@/components/new-analysis/uploadSlots';

describe('FileFormatReference', () => {
  it('shows tab-separated examples with the columns the R pipeline requires', () => {
    render(<FileFormatReference />);
    const blocks = Array.from(document.querySelectorAll('details pre')).map((p) => p.textContent);
    expect(blocks).toEqual([FORMAT_EXAMPLES.matrix, FORMAT_EXAMPLES.samples, FORMAT_EXAMPLES.contrasts]);

    expect(FORMAT_EXAMPLES.matrix.split('\n')[0].split('\t').slice(0, 2)).toEqual(['gene_id', 'gene_name']);
    expect(FORMAT_EXAMPLES.samples.split('\n')[0].split('\t').slice(0, 2)).toEqual(['sample_id', 'condition']);
    expect(FORMAT_EXAMPLES.contrasts.split('\n')[0].split('\t')).toEqual(['comparison', 'condition1', 'condition2']);
    for (const block of blocks) expect(block).not.toContain(',');
  });

  it('no longer documents the two-column group1/group2 layout', () => {
    render(<FileFormatReference />);
    expect(document.body.textContent).not.toMatch(/group1/);
    expect(screen.getByText(/A positive log2 fold change means higher in the test condition/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preparing your files' })).toHaveAttribute('href', '/docs/preparing-files');
  });

  it('matches the examples of the user guide', () => {
    const guide = fs.readFileSync(path.join(process.cwd(), 'content/docs/preparing-files.md'), 'utf8');
    const codeBlocks = Array.from(guide.matchAll(/```text\n([\s\S]*?)\n```/g)).map((m) => m[1]);
    expect(codeBlocks).toEqual([FORMAT_EXAMPLES.matrix, FORMAT_EXAMPLES.samples, FORMAT_EXAMPLES.contrasts]);
    expect(guide).not.toMatch(/File format reference/);
  });
});
