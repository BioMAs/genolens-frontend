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

  it.each([
    'Can you comment on the DE genes?',
    'How many DE genes are in the EST list?',
    'Why is DES down and LES up',
    'Is it a de novo change, est-ce que',
    'Pour or against the treatment effect?',
  ])('does not read the English question %j as French', (question) => {
    expect(detectLanguage(question)).toBe('en');
  });

  it('ignores a word written in capitals, however French it is', () => {
    expect(detectLanguage('LES DES genes')).toBe('en');
    expect(detectLanguage('les des genes')).toBe('fr');
  });

  it('does not read a gene symbol that starts like a French word as French', () => {
    expect(detectLanguage('Is sur1 or il6 or ces1 up in this comparison?')).toBe('en');
    expect(detectLanguage('Is SUR1 up and IL6 down, and CES1?')).toBe('en');
    // A French word glued to a digit is a symbol: split on letters alone, these would read fr.
    expect(detectLanguage('Quels genes: des1 et la2')).toBe('en');
  });

  it('reads an accent typed as a letter and a combining mark', () => {
    const decomposed = 'Quels g\u0065\u0300nes montent'; // e + combining grave
    expect(decomposed).not.toBe('Quels gènes montent');
    expect(detectLanguage(decomposed)).toBe('fr');
    expect(detectLanguage('Quels gènes montent')).toBe('fr');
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

  it('adds the thresholds the model stated, without a comparison sign', () => {
    expect(
      describeStep(call('list_deg_genes', { regulation: 'UP', padj_max: 0.01, logfc_min: 1 })),
    ).toBe('Listing up-regulated genes (padj 0.01, |log2FC| 1)…');
    expect(describeStep(call('list_deg_genes', { padj_max: '0.05' }))).toBe(
      'Listing differentially expressed genes (padj 0.05)…',
    );
    expect(describeStep(call('list_deg_genes', { logfc_min: '1e-1' }))).toBe(
      'Listing differentially expressed genes (|log2FC| 0.1)…',
    );
    const label = describeStep(call('list_deg_genes', { padj_max: 0.01, logfc_min: 1 }));
    for (const sign of ['\u2264', '\u2265', '<', '>', '=']) {
      expect(label).not.toContain(sign);
    }
  });

  it('drops a threshold the backend would refuse, as it drops a wrong-typed one', () => {
    const bare = 'Listing differentially expressed genes…';
    expect(describeStep(call('list_deg_genes', { padj_max: 0 }))).toBe(bare);
    expect(describeStep(call('list_deg_genes', { padj_max: -0.05 }))).toBe(bare);
    expect(describeStep(call('list_deg_genes', { padj_max: 1.5 }))).toBe(bare);
    expect(describeStep(call('list_deg_genes', { padj_max: '2' }))).toBe(bare);
    expect(describeStep(call('list_deg_genes', { logfc_min: -1.5 }))).toBe(bare);
    expect(describeStep(call('list_deg_genes', { logfc_min: '-1' }))).toBe(bare);
  });

  it('keeps the edges of the accepted ranges', () => {
    expect(describeStep(call('list_deg_genes', { padj_max: 1 }))).toContain('padj 1');
    expect(describeStep(call('list_deg_genes', { logfc_min: 0 }))).toContain('|log2FC| 0');
  });

  it('rejects numeric strings that are not plain decimals', () => {
    const bare = 'Listing differentially expressed genes…';
    for (const value of ['0x10', '0b1', '1_0', 'Infinity', '-Infinity', 'NaN', '1,5', '1 2', '']) {
      expect(describeStep(call('list_deg_genes', { padj_max: value, logfc_min: value }))).toBe(bare);
    }
  });

  it('reads the direction of a gene list as the backend does', () => {
    expect(describeStep(call('list_deg_genes', { regulation: ' Down ' }))).toBe(
      'Listing down-regulated genes…',
    );
    expect(describeStep(call('list_deg_genes', { regulation: 'up' }))).toBe(
      'Listing up-regulated genes…',
    );
    // 'ALL' and 'both' are refused by the backend: no direction.
    for (const regulation of ['ALL', 'both', '']) {
      expect(describeStep(call('list_deg_genes', { regulation }))).toBe(
        'Listing differentially expressed genes…',
      );
    }
  });

  it('reads the direction of a pathway lookup as the backend does', () => {
    expect(describeStep(call('get_enrichment_pathways', { regulation: 'up' }))).toBe(
      'Reading the enriched pathways (up-regulated)…',
    );
    // The backend upper-cases but does not trim: a padded value matches nothing.
    for (const regulation of [' UP', 'DOWN ', 'both']) {
      expect(describeStep(call('get_enrichment_pathways', { regulation }))).toBe(
        'Reading the enriched pathways…',
      );
    }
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

  it('cuts a long name by code point, never inside an emoji', () => {
    const emoji = '\u{1F600}';
    const gene = `${'x'.repeat(38)}${emoji}yyyy`;
    const label = describeStep(call('find_gene', { gene }));
    expect(label).toContain(`${'x'.repeat(38)}${emoji}…`);
    // `Array.from` walks code points: a lone surrogate would show up as a one-unit element.
    expect(Array.from(label).some((ch) => /^[\ud800-\udfff]$/.test(ch))).toBe(false);
    expect(describeSource(call('find_gene', { gene }))).toBe(`Gene ${'x'.repeat(38)}${emoji}…`);
  });

  it('keeps a name of exactly the limit whole', () => {
    const gene = 'g'.repeat(40);
    expect(describeStep(call('find_gene', { gene }))).toBe(`Looking up ${gene} across the project…`);
  });

  it('drops zero-width and bidirectional controls from a name', () => {
    const rlo = describeStep(call('find_gene', { gene: 'FKBP5\u202e' }));
    expect(rlo).toBe('Looking up FKBP5 across the project…');
    // Inside a name they are removed, not turned into a space.
    expect(describeStep(call('find_gene', { gene: 'FK\u200bBP\ufeff5\u2066' }))).toBe(
      'Looking up FKBP5 across the project…',
    );
    expect(describeSource(call('find_gene', { gene: '\u202eFKBP5\u202c' }))).toBe('Gene FKBP5');
  });

  it('drops C1 controls from a name', () => {
    expect(describeSource(call('find_gene', { gene: 'FKBP5\u0085\u009b' }))).toBe('Gene FKBP5');
  });

  it('falls back to the generic word when a name is only invisible', () => {
    const invisible = '\u200b\u200d\u202e\u2060\ufeff \u0085';
    expect(describeStep(call('find_gene', { gene: invisible }))).toBe(
      'Looking up a gene across the project…',
    );
    expect(describeSource(call('find_gene', { gene: invisible }))).toBe('Gene lookup');
    expect(describeStep(call('compare_comparisons', { other_comparison: invisible }))).toBe(
      'Comparing with another comparison…',
    );
    expect(describeStep(call(invisible))).toBe('Querying the data…');
    expect(describeSource(call(invisible))).toBe('Data query');
  });

  it('treats the Arabic letter mark as invisible', () => {
    const alm = '\u061c\u061c';
    expect(describeSource(call('find_gene', { gene: alm }))).toBe('Gene lookup');
    expect(describeSource(call('find_gene', { gene: 'FKBP5\u061c' }))).toBe('Gene FKBP5');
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
    expect(describeSource(call('list_deg_genes', { regulation: 'UP' }))).toBe('Up-regulated genes');
    expect(describeSource(call('list_deg_genes', { regulation: 'DOWN' }))).toBe(
      'Down-regulated genes',
    );
    expect(describeSource(call('get_enrichment_pathways'))).toBe('Enriched pathways');
    expect(
      describeSource(call('get_enrichment_pathways', { regulation: 'UP', category: 'GO' })),
    ).toBe('Enriched pathways (up-regulated, GO)');
  });

  it('states no threshold: the backend may clamp or read it otherwise than the model asked', () => {
    const label = describeSource(
      call('list_deg_genes', { regulation: 'DOWN', padj_max: 0.5, logfc_min: 3 }),
    );
    expect(label).toBe('Down-regulated genes');
    expect(label).not.toMatch(/padj|log2FC|\u2264|\u2265|[<>=0-9]/);
  });

  it('names an unknown tool as it is', () => {
    const label = describeSource(call('foo_bar'));
    expect(label).toContain('foo_bar');
  });

  it('quotes long names whole on demand, still on one line and without thresholds', () => {
    const gene = `GENE_${'X'.repeat(60)}`;
    expect(describeSource(call('find_gene', { gene }))).toBe(`Gene GENE_${'X'.repeat(34)}…`);
    expect(describeSource(call('find_gene', { gene }), { fullNames: true })).toBe(`Gene ${gene}`);

    const other = `Treated ${'long '.repeat(12)}\n vs Control`;
    expect(
      describeSource(call('compare_comparisons', { other_comparison: other }), { fullNames: true }),
    ).toBe(`Comparison with Treated ${'long '.repeat(12)}vs Control`);

    const category = 'C'.repeat(50);
    expect(
      describeSource(call('get_enrichment_pathways', { category }), { fullNames: true }),
    ).toBe(`Enriched pathways (${category})`);

    expect(
      describeSource(call('list_deg_genes', { regulation: 'UP', padj_max: 0.01 }), { fullNames: true }),
    ).toBe('Up-regulated genes');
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
