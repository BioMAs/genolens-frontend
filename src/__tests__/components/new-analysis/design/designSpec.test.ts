/**
 * Generators and naming for the multi-factor design builder.
 *
 * Contrast names become path segments of the reading page, so they must match the backend
 * pattern, never end like a static file (middleware), stay unique and stay within 50.
 */
import {
  MAX_CONTRASTS,
  addContrasts,
  canAdjustOnly,
  contrastName,
  dedupeNames,
  defaultReference,
  eachVsReferenceWithin,
  inDisplayOrder,
  emptySpec,
  manualContrast,
  needsOneFactorBuilder,
  newContrastCount,
  renameContrast,
  setCovariateType,
  setReference,
  setRole,
} from '@/components/new-analysis/design/designSpec';
import type { DesignContrast, DesignSpec } from '@/types';

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,99}$/;
const STATIC_FILE = /\.(ico|png|jpe?g|gif|webp|svg|txt|xml|webmanifest|js|css|map|woff2?)$/i;

const LEVELS = {
  treatment: ['ctrl', 'expo'],
  time: ['T0', 'T6', 'T24'],
  site: ['arm', 'leg'],
  donor: ['d1', 'd2', 'd3'],
  rin: ['1', '2'],
};

/** treatment x time, both studied, references ctrl / T0. */
function twoFactorSpec(): DesignSpec {
  let spec = emptySpec();
  spec = setRole(spec, 'treatment', 'studied', LEVELS.treatment);
  spec = setRole(spec, 'time', 'studied', LEVELS.time);
  return spec;
}

function contrast(name: string, test: Record<string, string>, reference: Record<string, string>): DesignContrast {
  return { name, kind: 'pairwise', test, reference };
}

describe('emptySpec', () => {
  it('has no factor and no contrast', () => {
    expect(emptySpec()).toEqual({ version: 1, factors: [], contrasts: [] });
  });
});

describe('inDisplayOrder', () => {
  it('sorts numbers inside labels as numbers, without touching the input', () => {
    const levels = ['T24', 'T0', 'T6'];
    expect(inDisplayOrder(levels)).toEqual(['T0', 'T6', 'T24']);
    expect(levels).toEqual(['T24', 'T0', 'T6']);
  });
});

describe('defaultReference', () => {
  it('picks the control-like level, not the first one that appears', () => {
    expect(defaultReference(['expo', 'ctrl'])).toBe('ctrl');
    expect(defaultReference(['drugA', 'Vehicle', 'drugB'])).toBe('Vehicle');
  });

  it('knows the usual names of a control, in any case, and returns the level as written', () => {
    ['ctrl', 'CONTROL', 'veh', 'Mock', 'WT', 'wildtype', 'Wild-Type', 'untreated', 'Baseline', 'placebo', 'DMSO', 't0', '0'].forEach(
      (control) => {
        expect(defaultReference(['zzz', 'aaa', control])).toBe(control);
      },
    );
  });

  it('matches the whole level, after trimming, not a part of it', () => {
    expect(defaultReference(['aaa', ' ctrl '])).toBe(' ctrl ');
    expect(defaultReference(['aaa', 'ctrl_2', 'control group'])).toBe('aaa');
  });

  it('takes the time-zero level of a shuffled time column', () => {
    expect(defaultReference(['T24', 'T0', 'T6'])).toBe('T0');
  });

  it('takes the first control-like level when several are, in the order given', () => {
    expect(defaultReference(['WT', 'ctrl'])).toBe('WT');
    expect(defaultReference(['ctrl', 'WT'])).toBe('ctrl');
  });

  it('falls back to the first level in display order when none looks like a control', () => {
    expect(defaultReference(['T24', 'T6', 'T12'])).toBe('T6');
    expect(defaultReference(['gamma', 'alpha', 'beta'])).toBe('alpha');
    expect(defaultReference(['10', '2', '1'])).toBe('1');
  });

  it('has none for a column without levels', () => {
    expect(defaultReference([])).toBeUndefined();
  });
});

describe('setRole', () => {
  it('gives a studied factor its first level as reference', () => {
    const spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    expect(spec.factors).toEqual([{ column: 'treatment', role: 'studied', reference: 'ctrl' }]);
  });

  it('gives a studied factor its control-like level as reference, whatever the sheet order', () => {
    // The sheet shows "expo" first: it is not the baseline.
    const spec = setRole(emptySpec(), 'treatment', 'studied', ['expo', 'ctrl']);
    expect(spec.factors).toEqual([{ column: 'treatment', role: 'studied', reference: 'ctrl' }]);
    // No control in sight: the first level the user sees in the list.
    const other = setRole(emptySpec(), 'time', 'studied', ['T24', 'T6', 'T12']);
    expect(other.factors).toEqual([{ column: 'time', role: 'studied', reference: 'T6' }]);
  });

  it('gives a covariate the categorical type and a pairing no extra field', () => {
    let spec = setRole(emptySpec(), 'site', 'covariate', LEVELS.site);
    spec = setRole(spec, 'donor', 'pairing', LEVELS.donor);
    expect(spec.factors).toEqual([
      { column: 'site', role: 'covariate', type: 'categorical' },
      { column: 'donor', role: 'pairing' },
    ]);
  });

  it('replaces the role of a column instead of duplicating it', () => {
    let spec = setRole(emptySpec(), 'site', 'covariate', LEVELS.site);
    spec = setRole(spec, 'site', 'pairing', LEVELS.site);
    expect(spec.factors).toEqual([{ column: 'site', role: 'pairing' }]);
  });

  it('removes the column with a null role', () => {
    let spec = setRole(emptySpec(), 'site', 'covariate', LEVELS.site);
    spec = setRole(spec, 'site', null, LEVELS.site);
    expect(spec.factors).toEqual([]);
  });

  it('drops the contrasts of a studied factor that is removed', () => {
    const base = twoFactorSpec();
    const spec = addContrasts(base, eachVsReferenceWithin(base, LEVELS, 'treatment', 'time'));
    expect(spec.contrasts).toHaveLength(3);

    const removed = setRole(spec, 'time', null, LEVELS.time);
    expect(removed.contrasts).toEqual([]);
    expect(removed.factors).toEqual([{ column: 'treatment', role: 'studied', reference: 'ctrl' }]);
  });

  it('drops the contrasts when a studied factor becomes a covariate', () => {
    const base = twoFactorSpec();
    const spec = addContrasts(base, eachVsReferenceWithin(base, LEVELS, 'treatment', 'time'));
    expect(setRole(spec, 'time', 'covariate', LEVELS.time).contrasts).toEqual([]);
  });

  it('drops the contrasts when a new studied factor is added', () => {
    let spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    spec = setRole(spec, 'site', 'covariate', LEVELS.site);
    spec = addContrasts(spec, [manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' })]);
    expect(spec.contrasts).toHaveLength(1);

    expect(setRole(spec, 'time', 'studied', LEVELS.time).contrasts).toEqual([]);
  });

  it('keeps the contrasts when a covariate is added or removed', () => {
    let spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    spec = setRole(spec, 'site', 'covariate', LEVELS.site);
    spec = addContrasts(spec, [manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' })]);

    const withPairing = setRole(spec, 'donor', 'pairing', LEVELS.donor);
    expect(withPairing.contrasts).toHaveLength(1);
    expect(setRole(withPairing, 'site', null, LEVELS.site).contrasts).toHaveLength(1);
  });

  it('does not mutate the spec it is given', () => {
    const spec = twoFactorSpec();
    const snapshot = JSON.parse(JSON.stringify(spec));
    setRole(spec, 'time', null, LEVELS.time);
    setRole(spec, 'site', 'covariate', LEVELS.site);
    expect(spec).toEqual(snapshot);
  });
});

describe('canAdjustOnly / needsOneFactorBuilder', () => {
  const studied = (n: number, extra: Array<'covariate' | 'pairing'> = []): DesignSpec => {
    let spec = emptySpec();
    const columns = ['treatment', 'time', 'site'].slice(0, n);
    columns.forEach((c) => {
      spec = setRole(spec, c, 'studied', LEVELS[c as keyof typeof LEVELS]);
    });
    extra.forEach((role, i) => {
      spec = setRole(spec, i === 0 ? 'rin' : 'donor', role, LEVELS.rin);
    });
    return spec;
  };

  it.each([
    ['no factor', emptySpec(), false, false],
    ['one studied factor alone', studied(1), false, true],
    ['one studied factor and a covariate', studied(1, ['covariate']), true, false],
    ['one studied factor and a pairing', studied(1, ['pairing']), true, false],
    ['one studied factor, a covariate and a pairing', studied(1, ['covariate', 'pairing']), true, false],
    ['two studied factors', studied(2), false, false],
    ['two studied factors and a covariate', studied(2, ['covariate']), false, false],
    ['three studied factors', studied(3), false, false],
  ])('%s', (_label, spec, adjustOnly, oneFactor) => {
    expect(canAdjustOnly(spec)).toBe(adjustOnly);
    expect(needsOneFactorBuilder(spec)).toBe(oneFactor);
  });

  it('is false for covariates alone', () => {
    const spec = setRole(emptySpec(), 'site', 'covariate', LEVELS.site);
    expect(canAdjustOnly(spec)).toBe(false);
    expect(needsOneFactorBuilder(spec)).toBe(false);
  });
});

describe('eachVsReferenceWithin', () => {
  it('compares each treatment with its reference at every time', () => {
    const spec = twoFactorSpec();
    const list = eachVsReferenceWithin(spec, LEVELS, 'treatment', 'time');

    expect(list.map((c) => c.name)).toEqual([
      'expo_vs_ctrl_at_T0',
      'expo_vs_ctrl_at_T6',
      'expo_vs_ctrl_at_T24',
    ]);
    expect(list[1]).toEqual({
      name: 'expo_vs_ctrl_at_T6',
      kind: 'pairwise',
      test: { treatment: 'expo', time: 'T6' },
      reference: { treatment: 'ctrl', time: 'T6' },
    });
  });

  it('compares each time with its reference within every treatment', () => {
    const spec = twoFactorSpec();
    const list = eachVsReferenceWithin(spec, LEVELS, 'time', 'treatment');

    expect(list.map((c) => c.name)).toEqual([
      'T6_vs_T0_at_ctrl',
      'T24_vs_T0_at_ctrl',
      'T6_vs_T0_at_expo',
      'T24_vs_T0_at_expo',
    ]);
  });

  it('holds the other studied factor at its reference when y is null', () => {
    const spec = twoFactorSpec();
    const list = eachVsReferenceWithin(spec, LEVELS, 'time', null);

    expect(list.map((c) => c.name)).toEqual(['T6_vs_T0_at_ctrl', 'T24_vs_T0_at_ctrl']);
    expect(list[0].test).toEqual({ treatment: 'ctrl', time: 'T6' });
    expect(list[0].reference).toEqual({ treatment: 'ctrl', time: 'T0' });
  });

  it('holds a third studied factor at its reference', () => {
    let spec = twoFactorSpec();
    spec = setRole(spec, 'site', 'studied', LEVELS.site);
    const list = eachVsReferenceWithin(spec, LEVELS, 'treatment', 'time');

    expect(list).toHaveLength(3);
    list.forEach((c) => {
      expect(c.test.site).toBe('arm');
      expect(c.reference.site).toBe('arm');
      expect(Object.keys(c.test).sort()).toEqual(['site', 'time', 'treatment']);
    });
    expect(list[0].name).toBe('expo_vs_ctrl_at_T0-arm');
  });

  it('uses the declared reference, not the first level', () => {
    const spec: DesignSpec = {
      ...twoFactorSpec(),
      factors: [
        { column: 'treatment', role: 'studied', reference: 'expo' },
        { column: 'time', role: 'studied', reference: 'T6' },
      ],
    };
    const list = eachVsReferenceWithin(spec, LEVELS, 'time', null);

    expect(list.map((c) => c.name)).toEqual(['T0_vs_T6_at_expo', 'T24_vs_T6_at_expo']);
  });

  it('returns nothing when x is not a studied factor or has no other level', () => {
    const spec = twoFactorSpec();
    expect(eachVsReferenceWithin(spec, LEVELS, 'site', null)).toEqual([]);
    expect(eachVsReferenceWithin(spec, { ...LEVELS, treatment: ['ctrl'] }, 'treatment', 'time')).toEqual([]);
  });

  it('returns raw levels in test and reference, never sanitised', () => {
    let spec = emptySpec();
    spec = setRole(spec, 'dose', 'studied', ['0 µM', '10 µM']);
    spec = setRole(spec, 'time', 'studied', ['T1/2', 'T2']);
    const list = eachVsReferenceWithin(spec, { dose: ['0 µM', '10 µM'], time: ['T1/2', 'T2'] }, 'dose', 'time');

    expect(list[0].test).toEqual({ dose: '10 µM', time: 'T1/2' });
    expect(list[0].reference).toEqual({ dose: '0 µM', time: 'T1/2' });
    expect(list[0].name).toBe('10-uM_vs_0-uM_at_T1-2');
  });
});

describe('contrastName', () => {
  const studied = ['treatment', 'time'];

  it('names a single difference with the shared levels', () => {
    expect(
      contrastName({ treatment: 'expo', time: 'T6' }, { treatment: 'ctrl', time: 'T6' }, studied),
    ).toBe('expo_vs_ctrl_at_T6');
  });

  it('omits the shared part when every studied factor differs', () => {
    expect(
      contrastName({ treatment: 'expo', time: 'T6' }, { treatment: 'ctrl', time: 'T0' }, studied),
    ).toBe('expo-T6_vs_ctrl-T0');
  });

  it('omits the shared part with a single studied factor', () => {
    expect(contrastName({ treatment: 'expo' }, { treatment: 'ctrl' }, ['treatment'])).toBe('expo_vs_ctrl');
  });

  it('sanitises and dedupes names', () => {
    expect(contrastName({ g: '10 µM' }, { g: '0' }, ['g'])).toBe('10-uM_vs_0');
    expect(contrastName({ g: 'T1/2' }, { g: 'T0' }, ['g'])).toBe('T1-2_vs_T0');

    // A name that would end like a static file gets "-x" appended.
    expect(contrastName({ g: 'b' }, { g: 'a.js' }, ['g'])).toBe('b_vs_a.js-x');
    expect(contrastName({ g: 'b' }, { g: 'logo.PNG' }, ['g'])).toBe('b_vs_logo.PNG-x');
    expect(contrastName({ g: 'b' }, { g: 'font.woff2' }, ['g'])).toBe('b_vs_font.woff2-x');

    // Two identical names become "x" and "x-2".
    const twins = dedupeNames([contrast('x', { g: 'a' }, { g: 'b' }), contrast('x', { g: 'c' }, { g: 'd' })]);
    expect(twins.map((c) => c.name)).toEqual(['x', 'x-2']);
  });

  it('collapses runs of replaced characters', () => {
    expect(contrastName({ g: 'a  /  b' }, { g: 'c' }, ['g'])).toBe('a-b_vs_c');
  });

  it('reads both micro signs as a u', () => {
    expect(contrastName({ g: '10 µM' }, { g: '0' }, ['g'])).toBe('10-uM_vs_0');
    expect(contrastName({ g: '10 μM' }, { g: '0' }, ['g'])).toBe('10-uM_vs_0');
    expect(contrastName({ g: '5µg' }, { g: 'ctrl' }, ['g'])).toBe('5ug_vs_ctrl');
    // Two doses that differ only by the sign no longer collapse to the same name.
    expect(contrastName({ g: '10 µM' }, { g: '10 mM' }, ['g'])).toBe('10-uM_vs_10-mM');
  });

  it('strips leading characters that are not alphanumeric from the start of the whole name', () => {
    expect(contrastName({ g: '-5 µM' }, { g: '0' }, ['g'])).toBe('5-uM_vs_0');
    expect(contrastName({ g: '+drug' }, { g: 'ctrl' }, ['g'])).toBe('drug_vs_ctrl');
    expect(contrastName({ g: '_a' }, { g: 'ctrl' }, ['g'])).toBe('a_vs_ctrl');
  });

  it('keeps a symbol that is not at the start of the name', () => {
    // "-1" and "+1" are real levels (a -1 / +1 coding): only the very first character is cleaned.
    expect(contrastName({ g: '1' }, { g: '-1' }, ['g'])).toBe('1_vs_-1');
    expect(contrastName({ g: '+1' }, { g: '-1' }, ['g'])).toBe('1_vs_-1');
    expect(contrastName({ g: 'ctrl', h: '-1' }, { g: 'drug', h: '-1' }, ['g', 'h'])).toBe('ctrl_vs_drug_at_-1');
  });

  it('keeps dots, plus signs and underscores that are legal', () => {
    expect(contrastName({ g: '0.1' }, { g: 'a+b' }, ['g'])).toBe('0.1_vs_a+b');
  });

  it('uses a placeholder for a value that sanitises to nothing', () => {
    const name = contrastName({ g: '§' }, { g: 'ctrl' }, ['g']);
    expect(name).toBe('x_vs_ctrl');
    expect(contrastName({ g: 'ctrl' }, { g: '---' }, ['g'])).toBe('ctrl_vs_x');
    expect(contrastName({ g: '§', h: '€' }, { g: 'ctrl', h: '€' }, ['g', 'h'])).toMatch(NAME_PATTERN);
  });

  it('never exceeds 100 characters and stays valid', () => {
    const long = 'a'.repeat(150);
    const name = contrastName({ g: long }, { g: 'b' }, ['g']);
    expect(name).toHaveLength(100);
    expect(name).toMatch(NAME_PATTERN);
  });

  it('keeps the forbidden-extension guard after truncation', () => {
    // 98 "a" + ".js" cut at 100 chars ends in ".j"; exercise the exact boundary instead.
    const base = 'a'.repeat(97);
    const name = contrastName({ g: `${base}.js` }, { g: 'b' }, ['g']);
    expect(name).toHaveLength(100);
    expect(name).toMatch(NAME_PATTERN);
    expect(name).not.toMatch(STATIC_FILE);

    const ending = contrastName({ g: 'b' }, { g: `${'a'.repeat(100)}.js` }, ['g']);
    expect(ending).toMatch(NAME_PATTERN);
    expect(ending).not.toMatch(STATIC_FILE);
  });

  it('always yields a valid name for awkward levels', () => {
    const awkward = [
      '10 µM', '10 μM', 'T1/2', '0.1', '06', '日本', '', ' ', '.', '..', '-', 'a.css', 'N/A', 'x.map', 'v1.xml',
      'µ', '-1', '+1', '_0', '--', '-.js',
    ];
    awkward.forEach((a) => {
      awkward.forEach((b) => {
        const name = contrastName({ g: a }, { g: b }, ['g']);
        expect(name).toMatch(NAME_PATTERN);
        expect(name).not.toMatch(STATIC_FILE);
      });
    });
  });
});

describe('manualContrast', () => {
  it('builds a pairwise contrast named from its own keys', () => {
    expect(manualContrast({ treatment: 'expo', time: 'T6' }, { treatment: 'ctrl', time: 'T0' })).toEqual({
      name: 'expo-T6_vs_ctrl-T0',
      kind: 'pairwise',
      test: { treatment: 'expo', time: 'T6' },
      reference: { treatment: 'ctrl', time: 'T0' },
    });
  });

  it('keeps the raw levels while only the name is sanitised', () => {
    const c = manualContrast({ g: '10 µM' }, { g: 'T1/2' });
    expect(c.test).toEqual({ g: '10 µM' });
    expect(c.reference).toEqual({ g: 'T1/2' });
    expect(c.name).toBe('10-uM_vs_T1-2');
  });

  it('copies its inputs', () => {
    const test = { g: 'a' };
    const reference = { g: 'b' };
    const c = manualContrast(test, reference);
    test.g = 'changed';
    expect(c.test).toEqual({ g: 'a' });
  });
});

describe('dedupeNames', () => {
  it('appends -2, -3 to duplicates and keeps the first name', () => {
    const list = [
      contrast('a', { g: '1' }, { g: '2' }),
      contrast('a', { g: '3' }, { g: '4' }),
      contrast('a', { g: '5' }, { g: '6' }),
      contrast('b', { g: '7' }, { g: '8' }),
    ];
    expect(dedupeNames(list).map((c) => c.name)).toEqual(['a', 'a-2', 'a-3', 'b']);
  });

  it('does not reuse a name that another contrast already carries', () => {
    const list = [
      contrast('x', { g: '1' }, { g: '2' }),
      contrast('x', { g: '3' }, { g: '4' }),
      contrast('x-2', { g: '5' }, { g: '6' }),
    ];
    const names = dedupeNames(list).map((c) => c.name);
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toBe('x');
    expect(names[2]).toBe('x-2');
  });

  it('keeps a 100-character name valid once deduped', () => {
    const long = 'a'.repeat(100);
    const list = [contrast(long, { g: '1' }, { g: '2' }), contrast(long, { g: '3' }, { g: '4' })];
    const names = dedupeNames(list).map((c) => c.name);

    expect(names[0]).toBe(long);
    expect(names[1]).toHaveLength(100);
    expect(names[1]).toBe(`${'a'.repeat(98)}-2`);
    names.forEach((n) => expect(n).toMatch(NAME_PATTERN));
  });

  it('keeps the suffix when ten or more duplicates push the length further', () => {
    const long = 'a'.repeat(100);
    const list = Array.from({ length: 12 }, (_, i) => contrast(long, { g: `${i}` }, { g: 'r' }));
    const names = dedupeNames(list).map((c) => c.name);

    expect(new Set(names).size).toBe(12);
    names.forEach((n) => {
      expect(n.length).toBeLessThanOrEqual(100);
      expect(n).toMatch(NAME_PATTERN);
    });
    expect(names[11]).toBe(`${'a'.repeat(97)}-12`);
  });

  it('does not mutate the list it is given', () => {
    const list = [contrast('a', { g: '1' }, { g: '2' }), contrast('a', { g: '3' }, { g: '4' })];
    dedupeNames(list);
    expect(list.map((c) => c.name)).toEqual(['a', 'a']);
  });
});

describe('addContrasts', () => {
  it('keeps one contrast when the same one is added twice', () => {
    const spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    const c = manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' });

    const once = addContrasts(spec, [c]);
    const twice = addContrasts(once, [manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' })]);
    expect(twice.contrasts).toHaveLength(1);
  });

  it('skips a duplicate inside the added list itself', () => {
    const spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    const c = manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' });
    expect(addContrasts(spec, [c, { ...c }]).contrasts).toHaveLength(1);
  });

  it('treats the same cells with another key order as identical', () => {
    const spec = twoFactorSpec();
    const a = manualContrast({ treatment: 'expo', time: 'T6' }, { treatment: 'ctrl', time: 'T6' });
    const b = manualContrast({ time: 'T6', treatment: 'expo' }, { time: 'T6', treatment: 'ctrl' });
    expect(addContrasts(addContrasts(spec, [a]), [b]).contrasts).toHaveLength(1);
  });

  it('keeps a contrast and its reverse as two contrasts', () => {
    const spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    const forward = manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' });
    const reverse = manualContrast({ treatment: 'ctrl' }, { treatment: 'expo' });
    const merged = addContrasts(spec, [forward, reverse]);
    expect(merged.contrasts.map((c) => c.name)).toEqual(['expo_vs_ctrl', 'ctrl_vs_expo']);
  });

  it('renames a colliding name instead of dropping the contrast', () => {
    const spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    const first = { ...manualContrast({ treatment: 'expo' }, { treatment: 'ctrl' }), name: 'mine' };
    const second = { ...manualContrast({ treatment: 'ctrl' }, { treatment: 'expo' }), name: 'mine' };
    const merged = addContrasts(addContrasts(spec, [first]), [second]);
    expect(merged.contrasts.map((c) => c.name)).toEqual(['mine', 'mine-2']);
  });

  it('does not add the 51st contrast', () => {
    const spec = setRole(emptySpec(), 'dose', 'studied', ['d0']);
    const many = Array.from({ length: 60 }, (_, i) => manualContrast({ dose: `d${i + 1}` }, { dose: 'd0' }));

    const capped = addContrasts(spec, many);
    expect(MAX_CONTRASTS).toBe(50);
    expect(capped.contrasts).toHaveLength(50);
    expect(capped.contrasts[49].test).toEqual({ dose: 'd50' });

    const more = addContrasts(capped, [manualContrast({ dose: 'd99' }, { dose: 'd0' })]);
    expect(more.contrasts).toHaveLength(50);
    expect(more.contrasts.some((c) => c.test.dose === 'd99')).toBe(false);
  });

  it('keeps names valid when truncation makes two generated names collide', () => {
    // Two levels that only differ past the 100th character of the name.
    const shared = 'a'.repeat(100);
    const doses = ['ctrl', `${shared}1`, `${shared}2`];
    const spec = setRole(emptySpec(), 'dose', 'studied', doses);
    const merged = addContrasts(spec, eachVsReferenceWithin(spec, { dose: doses }, 'dose', null));
    const names = merged.contrasts.map((c) => c.name);

    expect(merged.contrasts).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    names.forEach((n) => {
      expect(n.length).toBeLessThanOrEqual(100);
      expect(n).toMatch(NAME_PATTERN);
    });
    // The raw levels are untouched.
    expect(merged.contrasts[1].test).toEqual({ dose: `${shared}2` });
  });

  it('keeps every name unique and valid after merging', () => {
    const spec = twoFactorSpec();
    const list = eachVsReferenceWithin(spec, LEVELS, 'treatment', 'time');
    const merged = addContrasts(addContrasts(spec, list), eachVsReferenceWithin(spec, LEVELS, 'time', null));
    const names = merged.contrasts.map((c) => c.name);

    expect(new Set(names).size).toBe(names.length);
    names.forEach((n) => expect(n).toMatch(NAME_PATTERN));
  });

  it('does not mutate the spec it is given', () => {
    const spec = twoFactorSpec();
    const before = JSON.parse(JSON.stringify(spec));
    addContrasts(spec, eachVsReferenceWithin(spec, LEVELS, 'treatment', 'time'));
    expect(spec).toEqual(before);
  });
});

describe('setReference', () => {
  it('changes the reference without moving the column or touching the contrasts', () => {
    const base = twoFactorSpec();
    const spec = addContrasts(base, eachVsReferenceWithin(base, LEVELS, 'treatment', 'time'));
    const next = setReference(spec, 'treatment', 'expo');

    expect(next.factors).toEqual([
      { column: 'treatment', role: 'studied', reference: 'expo' },
      { column: 'time', role: 'studied', reference: 'T0' },
    ]);
    expect(next.contrasts).toEqual(spec.contrasts);
  });

  it('leaves a column that is not studied alone', () => {
    const spec = setRole(setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment), 'site', 'covariate', LEVELS.site);
    expect(setReference(spec, 'site', 'arm').factors).toEqual(spec.factors);
    expect(setReference(spec, 'unknown', 'arm').factors).toEqual(spec.factors);
  });

  it('does not mutate the spec it is given', () => {
    const spec = twoFactorSpec();
    const snapshot = JSON.parse(JSON.stringify(spec));
    setReference(spec, 'time', 'T6');
    expect(spec).toEqual(snapshot);
  });
});

describe('setCovariateType', () => {
  it('switches a covariate between categorical and numeric', () => {
    const spec = setRole(emptySpec(), 'rin', 'covariate', LEVELS.rin);
    expect(setCovariateType(spec, 'rin', 'numeric').factors).toEqual([
      { column: 'rin', role: 'covariate', type: 'numeric' },
    ]);
  });

  it('leaves a studied or pairing column alone', () => {
    let spec = setRole(emptySpec(), 'treatment', 'studied', LEVELS.treatment);
    spec = setRole(spec, 'donor', 'pairing', LEVELS.donor);
    expect(setCovariateType(spec, 'treatment', 'numeric').factors).toEqual(spec.factors);
    expect(setCovariateType(spec, 'donor', 'numeric').factors).toEqual(spec.factors);
  });
});

describe('renameContrast', () => {
  const spec = (): DesignSpec =>
    addContrasts(twoFactorSpec(), eachVsReferenceWithin(twoFactorSpec(), LEVELS, 'treatment', 'time'));

  it('renames one contrast and keeps its cells', () => {
    const next = renameContrast(spec(), 1, 'mine');
    expect(next.contrasts.map((c) => c.name)).toEqual(['expo_vs_ctrl_at_T0', 'mine', 'expo_vs_ctrl_at_T24']);
    expect(next.contrasts[1].test).toEqual({ treatment: 'expo', time: 'T6' });
  });

  it('sanitises what was typed', () => {
    expect(renameContrast(spec(), 0, ' T6 / 10 µM ').contrasts[0].name).toBe('T6-10-uM');
    expect(renameContrast(spec(), 0, '-_start').contrasts[0].name).toBe('start');
    expect(renameContrast(spec(), 0, 'logo.png').contrasts[0].name).toBe('logo.png-x');
    expect(renameContrast(spec(), 0, 'a'.repeat(150)).contrasts[0].name).toHaveLength(100);
  });

  it('keeps the old name when nothing usable was typed', () => {
    expect(renameContrast(spec(), 0, '   ')).toEqual(spec());
    expect(renameContrast(spec(), 0, '')).toEqual(spec());
  });

  it('never reuses the name of another contrast', () => {
    const next = renameContrast(spec(), 0, 'expo_vs_ctrl_at_T24');
    const names = next.contrasts.map((c) => c.name);
    expect(names[0]).toBe('expo_vs_ctrl_at_T24-2');
    expect(names[2]).toBe('expo_vs_ctrl_at_T24');
    expect(new Set(names).size).toBe(3);
  });

  it('keeps the contrast own name when it is retyped as is', () => {
    expect(renameContrast(spec(), 1, 'expo_vs_ctrl_at_T6')).toEqual(spec());
  });

  it('ignores an index that does not exist', () => {
    expect(renameContrast(spec(), 9, 'x')).toEqual(spec());
  });
});

describe('newContrastCount', () => {
  it('counts the contrasts that are neither present nor repeated', () => {
    const base = twoFactorSpec();
    const list = eachVsReferenceWithin(base, LEVELS, 'treatment', 'time');
    const spec = addContrasts(base, list.slice(0, 1));

    expect(newContrastCount(spec, list)).toBe(2);
    expect(newContrastCount(spec, [...list, ...list])).toBe(2);
    expect(newContrastCount(addContrasts(base, list), list)).toBe(0);
  });
});
