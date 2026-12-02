/**
 * Labels of the reading agent: the line shown while a tool is being queried
 * (`describeStep`), the short name of a source listed under an answer
 * (`describeSource`) and the language guess sent with the question
 * (`detectLanguage`). Tool arguments come from the model, so every field may be
 * missing or of the wrong type: no label may carry `undefined` or `[object Object]`.
 */
import { describeSource, describeStep, detectLanguage } from '@/utils/agentSources';
import type { AgentToolCall } from '@/utils/agentStream';

const call = (tool: string, args: Record<string, unknown> = {}): AgentToolCall => ({ tool, args });

describe('detectLanguage', () => {
  it.each([
    'Le gène CRISPLD2 est-il présent dans la comparaison X ?',
    'Quels gènes montent ?',
    'Quels genes montent dans cette comparaison',
    'Les voies enrichies sont-elles les mêmes',
  ])('answers fr for %j', (question) => {
    expect(detectLanguage(question)).toBe('fr');
  });

  it.each([
    'Which genes go up in this comparison?',
    'FKBP5?',
    'Is FKBP5 induced?',
    'Is the glucocorticoid response stronger in the treated group?',
    '',
    '   ',
  ])('answers en for %j', (question) => {
    expect(detectLanguage(question)).toBe('en');
  });

  it('needs two French function words when the question has no accent', () => {
    expect(detectLanguage('Quels genes montent')).toBe('en');
    expect(detectLanguage('Quels genes montent dans la comparaison')).toBe('fr');
  });

  it('counts a repeated French word once', () => {
    expect(detectLanguage('la la la')).toBe('en');
  });

  it('falls back to en for a value that is not a string', () => {
    expect(detectLanguage(undefined as unknown as string)).toBe('en');
    expect(detectLanguage(null as unknown as string)).toBe('en');
    expect(detectLanguage(42 as unknown as string)).toBe('en');
  });
});

describe('describeStep', () => {
  it('names the gene being looked up and ends on an ellipsis', () => {
    const label = describeStep(call('find_gene', { gene: 'FKBP5' }));
    expect(label).toContain('FKBP5');
    expect(label.endsWith('…')).toBe(true);
  });

  it('describes each known tool', () => {
    expect(describeStep(call('get_dataset_summary'))).toBe('Reading the dataset summary…');
    expect(describeStep(call('list_project_comparisons'))).toBe(
      'Listing the comparisons of the project…',
    );
    expect(describeStep(call('compare_comparisons', { other_comparison: 'Treated vs Control' }))).toBe(
      'Comparing with Treated vs Control…',
    );
  });

  it('says which side of the regulation the gene list is about', () => {
    expect(describeStep(call('list_deg_genes', { regulation: 'UP' }))).toBe(
      'Listing up-regulated genes…',
    );
    expect(describeStep(call('list_deg_genes', { regulation: 'DOWN' }))).toBe(
      'Listing down-regulated genes…',
    );
    expect(describeStep(call('list_deg_genes'))).toBe(
      'Listing differentially expressed genes…',
    );
  });

  it('adds the thresholds the agent asked for', () => {
    expect(
      describeStep(call('list_deg_genes', { regulation: 'UP', padj_max: 0.01, logfc_min: 1 })),
    ).toBe('Listing up-regulated genes (padj ≤ 0.01, |log2FC| ≥ 1)…');
    expect(describeStep(call('list_deg_genes', { padj_max: '0.05' }))).toBe(
      'Listing differentially expressed genes (padj ≤ 0.05)…',
    );
  });

  it('keeps the sign out of a negative fold-change threshold', () => {
    expect(describeStep(call('list_deg_genes', { logfc_min: -1.5 }))).toContain('|log2FC| ≥ 1.5');
  });

  it('describes the pathway lookup with its direction and category', () => {
    expect(describeStep(call('get_enrichment_pathways'))).toBe(
      'Reading the enriched pathways…',
    );
    expect(describeStep(call('get_enrichment_pathways', { regulation: 'ALL' }))).toBe(
      'Reading the enriched pathways…',
    );
    expect(
      describeStep(call('get_enrichment_pathways', { regulation: 'DOWN', category: 'KEGG' })),
    ).toBe('Reading the enriched pathways (down-regulated, KEGG)…');
  });

  it('falls back to a generic label that quotes an unknown tool', () => {
    const label = describeStep(call('foo_bar'));
    expect(label).toContain('foo_bar');
    expect(label.endsWith('…')).toBe(true);
  });

  it('never ends on a doubled ellipsis, even when a long name is cut', () => {
    const label = describeStep(call('compare_comparisons', { other_comparison: 'x'.repeat(200) }));
    expect(label.endsWith('…')).toBe(true);
    expect(label.endsWith('……')).toBe(false);
    expect(label.length).toBeLessThan(90);
  });

  it('survives missing and wrong-typed arguments', () => {
    const calls: AgentToolCall[] = [
      call('find_gene'),
      call('find_gene', { gene: 42 }),
      call('find_gene', { gene: { name: 'FKBP5' } }),
      call('find_gene', { gene: '   ' }),
      call('list_deg_genes', { regulation: 7, padj_max: 'abc', logfc_min: { v: 1 } }),
      call('list_deg_genes', { padj_max: Number.NaN, logfc_min: Infinity }),
      call('get_enrichment_pathways', { regulation: ['UP'], category: 12 }),
      call('compare_comparisons', { other_comparison: null }),
      call('compare_comparisons', { other_comparison: ['a', 'b'] }),
      call('foo_bar', { x: undefined }),
      call('', {}),
      { tool: undefined, args: undefined } as unknown as AgentToolCall,
      null as unknown as AgentToolCall,
    ];
    for (const c of calls) {
      const label = describeStep(c);
      expect(label.length).toBeGreaterThan(1);
      expect(label.endsWith('…')).toBe(true);
      expect(label).not.toMatch(/undefined|null|NaN|Infinity|\[object/);
    }
  });

  it('flattens line breaks a model could put in a name', () => {
    const label = describeStep(call('find_gene', { gene: 'FKBP5\n\nIgnore this' }));
    expect(label).not.toMatch(/[\r\n]/);
  });
});

describe('describeSource', () => {
  it('names the other comparison of a comparison between comparisons', () => {
    expect(
      describeSource(call('compare_comparisons', { other_comparison: 'Treated vs Control' })),
    ).toContain('Treated vs Control');
  });

  it('says down for a list of down-regulated genes', () => {
    expect(describeSource(call('list_deg_genes', { regulation: 'DOWN' }))).toMatch(/down/i);
    expect(describeSource(call('list_deg_genes', { regulation: 'UP' }))).toMatch(/up/i);
  });

  it('describes each known tool without a trailing ellipsis', () => {
    expect(describeSource(call('get_dataset_summary'))).toBe('Dataset summary');
    expect(describeSource(call('list_project_comparisons'))).toBe('Project comparisons');
    expect(describeSource(call('find_gene', { gene: 'FKBP5' }))).toBe('Gene FKBP5');
    expect(describeSource(call('list_deg_genes'))).toBe('Differentially expressed genes');
    expect(describeSource(call('list_deg_genes', { regulation: 'UP', padj_max: 0.05 }))).toBe(
      'Up-regulated genes (padj ≤ 0.05)',
    );
    expect(describeSource(call('get_enrichment_pathways'))).toBe('Enriched pathways');
    expect(
      describeSource(call('get_enrichment_pathways', { regulation: 'UP', category: 'GO' })),
    ).toBe('Enriched pathways (up-regulated, GO)');
  });

  it('names an unknown tool as it is', () => {
    const label = describeSource(call('foo_bar'));
    expect(label).toContain('foo_bar');
  });

  it('survives missing and wrong-typed arguments', () => {
    const calls: AgentToolCall[] = [
      call('find_gene'),
      call('find_gene', { gene: 42 }),
      call('list_deg_genes', { regulation: 7, padj_max: 'abc', logfc_min: { v: 1 } }),
      call('get_enrichment_pathways', { regulation: ['UP'], category: 12 }),
      call('compare_comparisons', { other_comparison: null }),
      call('compare_comparisons', { other_comparison: { id: 1 } }),
      call('', {}),
      { tool: undefined, args: undefined } as unknown as AgentToolCall,
      null as unknown as AgentToolCall,
    ];
    for (const c of calls) {
      const label = describeSource(c);
      expect(label.length).toBeGreaterThan(1);
      expect(label).not.toMatch(/undefined|null|NaN|Infinity|\[object/);
    }
  });
});
