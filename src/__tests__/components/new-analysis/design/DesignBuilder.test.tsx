/**
 * The multi-factor design builder: roles per sample-sheet column, generated contrasts, and the
 * server's live reading of the design.
 *
 * `useDesignCheck` is mocked with a small stand-in for the server: it always answers with the
 * sheet's levels, echoes the spec's contrasts as estimable, and lets a test change the answer.
 */
import type React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

import DesignBuilder from '@/components/new-analysis/design/DesignBuilder';
import type { DesignCheck, DesignSpec } from '@/types';

jest.mock('@/hooks/useDesignCheck', () => ({ useDesignCheck: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useDesignCheck } = require('@/hooks/useDesignCheck') as { useDesignCheck: jest.Mock };

const SHEET: DesignCheck['columns'] = [
  { column: 'treatment', levels: ['ctrl', 'expo'], n_missing: 0, numeric: false },
  // Shuffled in the sheet: first appearance is T0, T24, T6.
  { column: 'time', levels: ['T0', 'T24', 'T6'], n_missing: 0, numeric: false },
  { column: 'donor', levels: ['d1', 'd2', 'd3'], n_missing: 0, numeric: false },
  { column: 'rin', levels: ['7.1', '8.2'], n_missing: 0, numeric: true },
  { column: 'batch', levels: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8'], n_missing: 0, numeric: false },
];

const refetch = jest.fn();

/** What the server would answer for `spec`: the levels always, the rest from the studied factors. */
function checkFor(spec: DesignSpec, columns = SHEET): DesignCheck {
  const studied = spec.factors.filter((f) => f.role === 'studied');
  return {
    sample_id_column: 'sample_id',
    columns,
    cells: studied.length > 0 ? [{ id: 'c1', label: 'ctrl · T0', levels: {}, n: 3 }] : [],
    formula: studied.length > 0 ? `~ ${studied.map((f) => f.column).join(' × ')}` : '~ 1',
    adjusted_for: spec.factors.filter((f) => f.role !== 'studied').map((f) => f.column),
    n_samples: 18,
    // A levels-only call answers 0 here: it means nothing until a factor is studied.
    residual_df: studied.length > 0 ? 11 : 0,
    excluded_samples: [],
    contrasts: spec.contrasts.map((c) => ({
      name: c.name,
      label: `label of ${c.name}`,
      estimable: true,
      n_test: 3,
      n_ref: 3,
    })),
    problems: [],
    ok: true,
  };
}

type HookAnswer = { check?: DesignCheck; isChecking?: boolean; error?: string | null };

/** Replaces the server stand-in: `answer` gets the spec and the default check. */
function serve(answer: (spec: DesignSpec, check: DesignCheck) => HookAnswer) {
  useDesignCheck.mockImplementation(({ spec }: { spec: DesignSpec }) => {
    const out = answer(spec, checkFor(spec));
    return {
      check: out.check,
      isChecking: out.isChecking ?? false,
      error: out.error ?? null,
      refetch,
    };
  });
}

function renderBuilder() {
  const onChange = jest.fn();
  const utils = render(
    <DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s1" onChange={onChange} />,
  );
  return { onChange, ...utils };
}

const lastEmitted = (onChange: jest.Mock): DesignSpec | null => onChange.mock.calls.at(-1)?.[0] ?? null;

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const setRoleOf = (column: string, role: 'ignore' | 'studied' | 'covariate' | 'pairing') =>
  choose(`Role of ${column}`, role);

/** treatment x time, both studied. */
function studyTwoFactors() {
  setRoleOf('treatment', 'studied');
  setRoleOf('time', 'studied');
}

beforeEach(() => {
  jest.clearAllMocks();
  serve((_spec, check) => ({ check }));
});

describe('DesignBuilder columns', () => {
  it('renders one row per sheet column with its levels', () => {
    renderBuilder();

    SHEET.forEach(({ column }) => {
      expect(screen.getByLabelText(`Role of ${column}`)).toHaveValue('ignore');
    });
    expect(screen.getByText('ctrl, expo')).toBeInTheDocument();
    expect(screen.getByText('d1, d2, d3')).toBeInTheDocument();
    // First six levels only, and how many are hidden.
    expect(screen.getByText('b1, b2, b3, b4, b5, b6')).toBeInTheDocument();
    expect(screen.getByText('+2 more')).toBeInTheDocument();
    expect(screen.queryByText(/b7/)).not.toBeInTheDocument();
  });

  it('shows the levels in natural order without changing what is sent', () => {
    const { onChange } = renderBuilder();
    // The sheet gives T0, T24, T6.
    expect(screen.getByText('T0, T6, T24')).toBeInTheDocument();

    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const spec = lastEmitted(onChange) as DesignSpec;
    const times = spec.contrasts.map((c) => c.test.time);
    // Listed in the displayed order, each value verbatim.
    expect(times).toEqual(['T0', 'T6', 'T24']);
  });

  it('keeps a level such as "06" as it is', () => {
    serve((spec) => ({
      check: checkFor(spec, [{ column: 'day', levels: ['06', '10'], n_missing: 0, numeric: false }, SHEET[0]]),
    }));
    const { onChange } = renderBuilder();
    setRoleOf('day', 'studied');
    setRoleOf('treatment', 'studied');
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.factors[0]).toEqual({ column: 'day', role: 'studied', reference: '06' });
  });

  it('starts a studied factor on its control level, not on the first level of the sheet', () => {
    serve((spec) => ({
      check: checkFor(spec, [
        // "expo" appears first in the sheet: it is not the baseline.
        { column: 'treatment', levels: ['expo', 'ctrl'], n_missing: 0, numeric: false },
        // No control-like level: the first of the list the user sees (display order).
        { column: 'dose', levels: ['30', '10', '20'], n_missing: 0, numeric: false },
        { column: 'time', levels: ['T24', 'T6', 'T0'], n_missing: 0, numeric: false },
      ]),
    }));
    const { onChange } = renderBuilder();
    setRoleOf('treatment', 'studied');
    setRoleOf('dose', 'studied');
    setRoleOf('time', 'studied');

    expect(screen.getByLabelText('Reference of treatment')).toHaveValue('ctrl');
    expect(screen.getByLabelText('Reference of dose')).toHaveValue('10');
    expect(screen.getByLabelText('Reference of time')).toHaveValue('T0');

    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.factors).toEqual([
      { column: 'treatment', role: 'studied', reference: 'ctrl' },
      { column: 'dose', role: 'studied', reference: '10' },
      { column: 'time', role: 'studied', reference: 'T0' },
    ]);
    // Every contrast reads "expo vs ctrl", none the other way round.
    expect(spec.contrasts.every((c) => c.test.treatment === 'expo' && c.reference.treatment === 'ctrl')).toBe(true);
  });

  it('offers a numeric adjustment only for a numeric column', () => {
    renderBuilder();
    setRoleOf('donor', 'covariate');
    setRoleOf('rin', 'covariate');

    const donorType = screen.getByLabelText('Type of donor');
    const rinType = screen.getByLabelText('Type of rin');
    expect(within(donorType).getByRole('option', { name: 'Numeric' })).toBeDisabled();
    expect(within(rinType).getByRole('option', { name: 'Numeric' })).toBeEnabled();
    expect(rinType).toHaveValue('categorical');
  });

  it('sends the chosen type of an adjustment column', () => {
    const { onChange } = renderBuilder();
    setRoleOf('treatment', 'studied');
    setRoleOf('rin', 'covariate');
    choose('Type of rin', 'numeric');

    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.factors).toContainEqual({ column: 'rin', role: 'covariate', type: 'numeric' });
  });

  it('changes a reference without moving the column or losing the contrasts', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect((lastEmitted(onChange) as DesignSpec).contrasts).toHaveLength(3);

    choose('Reference of treatment', 'expo');

    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.factors).toEqual([
      { column: 'treatment', role: 'studied', reference: 'expo' },
      { column: 'time', role: 'studied', reference: 'T0' },
    ]);
    expect(spec.contrasts).toHaveLength(3);
  });

  it('forgets a column set back to Ignore', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    setRoleOf('time', 'ignore');

    expect(screen.queryByLabelText('Reference of time')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe('DesignBuilder contrasts', () => {
  it('choosing two studied factors and the generator lists the contrasts', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    ['expo_vs_ctrl_at_T0', 'expo_vs_ctrl_at_T6', 'expo_vs_ctrl_at_T24'].forEach((name) => {
      expect(screen.getByDisplayValue(name)).toBeInTheDocument();
    });
    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.contrasts).toHaveLength(3);
    expect(spec.factors.map((f) => f.column)).toEqual(['treatment', 'time']);
    expect(spec.contrasts[1]).toEqual({
      name: 'expo_vs_ctrl_at_T6',
      kind: 'pairwise',
      test: { treatment: 'expo', time: 'T6' },
      reference: { treatment: 'ctrl', time: 'T6' },
    });
  });

  it('shows the server label of each contrast', () => {
    renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    expect(screen.getByText('label of expo_vs_ctrl_at_T6')).toBeInTheDocument();
  });

  it('can compare each time within each treatment, or on its own', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    choose('Each level of', 'time');
    choose('within each level of', 'treatment');
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect((lastEmitted(onChange) as DesignSpec).contrasts).toHaveLength(4);

    choose('within each level of', '__none__');
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    // The two "on its own" contrasts at the reference treatment already exist.
    expect((lastEmitted(onChange) as DesignSpec).contrasts).toHaveLength(4);
  });

  it('names the reference of the compared factor in the generator, and follows a change', () => {
    renderBuilder();
    studyTwoFactors();
    expect(screen.getByText(/vs its reference, ctrl,/)).toBeInTheDocument();

    choose('Reference of treatment', 'expo');
    expect(screen.getByText(/vs its reference, expo,/)).toBeInTheDocument();

    // Another factor compared: its own reference is the one named.
    choose('Each level of', 'time');
    expect(screen.getByText(/vs its reference, T0,/)).toBeInTheDocument();
  });

  it('names the reference when one factor is only adjusted', () => {
    renderBuilder();
    setRoleOf('treatment', 'studied');
    setRoleOf('donor', 'pairing');
    expect(screen.getByText(/vs its reference, ctrl, adjusted for donor/)).toBeInTheDocument();
  });

  it('says what the "no second factor" choice does with the other factors', () => {
    renderBuilder();
    studyTwoFactors();
    const within_ = within(screen.getByLabelText('within each level of'));
    const none = within_.getByRole('option', { name: '— (other factors held at their reference)' });
    expect(none).toHaveValue('__none__');
    expect(within_.queryByRole('option', { name: 'none' })).not.toBeInTheDocument();
  });

  it('does not add the same contrasts twice', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    expect((lastEmitted(onChange) as DesignSpec).contrasts).toHaveLength(3);
  });

  it('one studied factor without adjustment shows the one-factor message and no generator', () => {
    const { onChange } = renderBuilder();
    setRoleOf('treatment', 'studied');

    expect(
      screen.getByText('Use the one-factor builder for a single factor with no adjustment.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add these contrasts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add this contrast' })).not.toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('offers to go back to Build from the one-factor message, when the parent can switch', () => {
    const onUseBuilder = jest.fn();
    render(
      <DesignBuilder
        projectId="p1"
        matrixDatasetId="m1"
        samplesDatasetId="s1"
        onChange={jest.fn()}
        onUseBuilder={onUseBuilder}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Use Build instead' })).not.toBeInTheDocument();

    setRoleOf('treatment', 'studied');
    fireEvent.click(screen.getByRole('button', { name: 'Use Build instead' }));
    expect(onUseBuilder).toHaveBeenCalledTimes(1);
  });

  it('offers no way back without a parent to switch the mode', () => {
    renderBuilder();
    setRoleOf('treatment', 'studied');
    expect(screen.queryByRole('button', { name: 'Use Build instead' })).not.toBeInTheDocument();
  });

  it('numbers the contrast name fields, so a screen reader can tell them apart', () => {
    renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    expect(screen.getByLabelText('Name of contrast 1')).toHaveValue('expo_vs_ctrl_at_T0');
    expect(screen.getByLabelText('Name of contrast 2')).toHaveValue('expo_vs_ctrl_at_T6');
    expect(screen.getByLabelText('Name of contrast 3')).toHaveValue('expo_vs_ctrl_at_T24');
    expect(screen.queryByLabelText('Contrast name')).not.toBeInTheDocument();
  });

  it('one studied factor with an adjustment generates each level against its reference', () => {
    const { onChange } = renderBuilder();
    setRoleOf('treatment', 'studied');
    setRoleOf('donor', 'pairing');

    expect(screen.queryByText(/Use the one-factor builder/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('within each level of')).not.toBeInTheDocument();
    expect(screen.getByText(/adjusted for donor/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.contrasts.map((c) => c.name)).toEqual(['expo_vs_ctrl']);
  });

  it('adds a contrast cell against cell', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();

    choose('Test level of treatment', 'expo');
    choose('Test level of time', 'T6');
    choose('Reference level of treatment', 'ctrl');
    choose('Reference level of time', 'T0');
    fireEvent.click(screen.getByRole('button', { name: 'Add this contrast' }));

    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.contrasts).toEqual([
      {
        name: 'expo-T6_vs_ctrl-T0',
        kind: 'pairwise',
        test: { treatment: 'expo', time: 'T6' },
        reference: { treatment: 'ctrl', time: 'T0' },
      },
    ]);
  });

  it('will not add a contrast whose two sides are the same cell', () => {
    renderBuilder();
    studyTwoFactors();

    choose('Test level of treatment', 'ctrl');
    expect(screen.getByRole('button', { name: 'Add this contrast' })).toBeDisabled();
  });

  it('renames a contrast and cleans the name when the field is left', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const field = screen.getByLabelText('Name of contrast 1');
    fireEvent.change(field, { target: { value: 'T6 / 10 µM' } });
    // Still what the user typed while they type.
    expect(field).toHaveValue('T6 / 10 µM');
    fireEvent.blur(field);

    expect(field).toHaveValue('T6-10-uM');
    const spec = lastEmitted(onChange) as DesignSpec;
    expect(spec.contrasts[0].name).toBe('T6-10-uM');
    expect(spec.contrasts[0].test).toEqual({ treatment: 'expo', time: 'T0' });
  });

  // The builder may sit inside a form one day: Enter in the name field must not submit it, and
  // commits the name the way leaving the field does.
  it('commits the contrast name on Enter without submitting a surrounding form', () => {
    const onChange = jest.fn();
    const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s1" onChange={onChange} />
      </form>,
    );
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const field = screen.getByLabelText('Name of contrast 1');
    fireEvent.change(field, { target: { value: 'T6 / 10 µM' } });
    // `fireEvent` answers false when the event's default action was cancelled.
    const notCancelled = fireEvent.keyDown(field, { key: 'Enter' });

    expect(notCancelled).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(field).toHaveValue('T6-10-uM');
    expect((lastEmitted(onChange) as DesignSpec).contrasts[0].name).toBe('T6-10-uM');
  });

  it('leaves the other keys of the name field alone', () => {
    renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    const field = screen.getByLabelText('Name of contrast 1');
    expect(fireEvent.keyDown(field, { key: 'a' })).toBe(true);
  });

  it('puts the old name back when the field is left empty', () => {
    renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const field = screen.getByLabelText('Name of contrast 1');
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.blur(field);
    expect(field).toHaveValue('expo_vs_ctrl_at_T0');
  });

  it('removes a contrast', () => {
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove contrast expo_vs_ctrl_at_T6' }));

    expect(screen.queryByDisplayValue('expo_vs_ctrl_at_T6')).not.toBeInTheDocument();
    expect((lastEmitted(onChange) as DesignSpec).contrasts).toHaveLength(2);
  });

  it('keeps 50 contrasts and says the rest was left out', () => {
    const levels = ['d0', ...Array.from({ length: 59 }, (_, i) => `d${i + 1}`)];
    serve((spec) => ({
      check: checkFor(spec, [
        { column: 'dose', levels, n_missing: 0, numeric: false },
        { column: 'donor', levels: ['d1', 'd2'], n_missing: 0, numeric: false },
      ]),
    }));
    const { onChange } = renderBuilder();
    setRoleOf('dose', 'studied');
    setRoleOf('donor', 'pairing');
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    expect((lastEmitted(onChange) as DesignSpec).contrasts).toHaveLength(50);
    expect(screen.getByText('Only the first 50 contrasts were kept.')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Remove contrast/ })[0]);
    expect(screen.queryByText('Only the first 50 contrasts were kept.')).not.toBeInTheDocument();
  });
});

describe('DesignBuilder cap notice', () => {
  function overFifty() {
    const levels = ['d0', ...Array.from({ length: 59 }, (_, i) => `d${i + 1}`)];
    serve((spec) => ({
      check: checkFor(spec, [
        { column: 'dose', levels, n_missing: 0, numeric: false },
        { column: 'donor', levels: ['d1', 'd2'], n_missing: 0, numeric: false },
        { column: 'site', levels: ['arm', 'leg'], n_missing: 0, numeric: false },
      ]),
    }));
    renderBuilder();
    setRoleOf('dose', 'studied');
    setRoleOf('donor', 'pairing');
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect(screen.getByText('Only the first 50 contrasts were kept.')).toBeInTheDocument();
  }

  it('is gone once a role changes: the list it spoke of is not what is on screen any more', () => {
    overFifty();
    setRoleOf('site', 'covariate');
    expect(screen.queryByText('Only the first 50 contrasts were kept.')).not.toBeInTheDocument();
  });
});

describe('DesignBuilder check', () => {
  it('reports no design until there is a contrast, then the spec once the server agrees', () => {
    const { onChange } = renderBuilder();
    expect(onChange).toHaveBeenLastCalledWith(null);

    studyTwoFactors();
    expect(onChange).toHaveBeenLastCalledWith(null);

    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect(lastEmitted(onChange)).not.toBeNull();
  });

  it('does not call onChange again when it re-renders with nothing new', () => {
    const { onChange, rerender } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    const calls = onChange.mock.calls.length;

    const other = jest.fn();
    rerender(<DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s1" onChange={other} />);
    rerender(<DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s1" onChange={other} />);

    expect(onChange.mock.calls.length).toBe(calls);
    expect(other).not.toHaveBeenCalled();
  });

  it('does not loop when the hook hands out a new object on every render', () => {
    // checkFor builds a fresh check each call; nothing may re-fire because of that alone.
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect(onChange.mock.calls.length).toBeLessThan(10);
  });

  it('blocking problem disables and reports', () => {
    serve((_spec, check) => ({
      check: {
        ...check,
        ok: false,
        problems: [
          {
            code: 'single_level_factor',
            msg: 'Column "time" has a single level, so it cannot be studied.',
            blocking: true,
            column: 'time',
            contrast: null,
          },
          {
            code: 'small_cell',
            msg: 'Cell "expo · T6" has only one sample.',
            blocking: false,
            column: null,
            contrast: null,
          },
        ],
      },
    }));
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    expect(onChange).toHaveBeenLastCalledWith(null);
    const blocking = screen.getByText('Column "time" has a single level, so it cannot be studied.');
    expect(blocking.closest('li')).toHaveAttribute('data-blocking', 'true');
    const warning = screen.getByText('Cell "expo · T6" has only one sample.');
    expect(warning.closest('li')).toHaveAttribute('data-blocking', 'false');
  });

  it('shows check error and blocks launch', () => {
    serve(() => ({ error: 'Could not check the design. Please try again.' }));
    const { onChange } = renderBuilder();

    expect(screen.getByText('Could not check the design. Please try again.')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('blocks launch when the check fails after a design was valid', () => {
    let failing = false;
    serve((_spec, check) => (failing ? { error: 'Network Error' } : { check }));
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect(lastEmitted(onChange)).not.toBeNull();

    failing = true;
    choose('Reference of time', 'T6');

    expect(screen.getByText('Network Error')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(null);
    // The columns and contrasts the user built stay on screen, ready for a retry.
    expect(screen.getByLabelText('Role of treatment')).toHaveValue('studied');
    expect(screen.getAllByLabelText(/^Name of contrast \d+$/)).toHaveLength(3);
    // No label from a check that is no longer there.
    expect(screen.queryByText(/^label of/)).not.toBeInTheDocument();
  });

  it('lets an error win over a check that comes with it', () => {
    let failing = false;
    serve((_spec, check) => (failing ? { check, error: 'Network Error' } : { check }));
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect(lastEmitted(onChange)).not.toBeNull();

    failing = true;
    choose('Reference of time', 'T6');

    expect(screen.getByText('Network Error')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText(/^label of/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Model:/)).not.toBeInTheDocument();
  });

  it('offers to try again after an error', () => {
    serve(() => ({ error: 'Network Error' }));
    renderBuilder();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('does not offer to try again while the retry runs', () => {
    serve(() => ({ error: 'Network Error', isChecking: true }));
    renderBuilder();

    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
  });

  it('says it is reading the sheet while the first answer is on its way', () => {
    serve(() => ({ isChecking: true }));
    renderBuilder();

    expect(screen.getByText('Reading the sample sheet…')).toBeInTheDocument();
    expect(screen.queryByLabelText('Role of treatment')).not.toBeInTheDocument();
  });

  it('keeps the columns on screen while a new check is on its way', () => {
    let pending = false;
    serve((_spec, check) => (pending ? { isChecking: true } : { check }));
    const { onChange } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    pending = true;
    choose('Reference of time', 'T6');

    expect(screen.getByLabelText('Role of treatment')).toHaveValue('studied');
    expect(screen.getByText('Checking the design…')).toBeInTheDocument();
    // A design nobody checked is not offered.
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('asks for datasets before it has anything to show', () => {
    render(<DesignBuilder projectId="p1" matrixDatasetId={null} samplesDatasetId="s1" onChange={jest.fn()} />);
    expect(screen.getByText(/Upload and process the counts matrix and the sample sheet first/)).toBeInTheDocument();
  });

  it('marks non-estimable contrasts', () => {
    serve((_spec, check) => ({
      check: {
        ...check,
        ok: false,
        contrasts: check.contrasts.map((c) => ({ ...c, estimable: c.name !== 'expo_vs_ctrl_at_T6' })),
      },
    }));
    renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    const rows = screen.getAllByRole('listitem').filter((li) => li.querySelector('[aria-label^="Name of contrast"]'));
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText('Not estimable')).toBeInTheDocument();
    expect(within(rows[0]).queryByText('Not estimable')).not.toBeInTheDocument();
    expect(within(rows[2]).queryByText('Not estimable')).not.toBeInTheDocument();
  });

  it('never marks a contrast not estimable when the server did not judge them (too many)', () => {
    serve((_spec, check) => ({
      check: {
        ...check,
        ok: false,
        // Past 50 the backend flags every contrast without judging it.
        contrasts: check.contrasts.map((c) => ({ ...c, estimable: false })),
        problems: [
          {
            code: 'too_many_contrasts',
            msg: 'At most 50 contrasts per analysis.',
            blocking: true,
            column: null,
            contrast: null,
          },
        ],
      },
    }));
    renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));

    expect(screen.getByText('At most 50 contrasts per analysis.')).toBeInTheDocument();
    expect(screen.queryByText('Not estimable')).not.toBeInTheDocument();
  });

  it('shows the model and residual df once a factor is studied, not before', () => {
    renderBuilder();
    expect(screen.queryByText(/Model:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/residual df/i)).not.toBeInTheDocument();

    setRoleOf('treatment', 'studied');
    setRoleOf('donor', 'pairing');

    expect(screen.getByText('Model: ~ treatment')).toBeInTheDocument();
    expect(screen.getByText(/11 residual df/)).toBeInTheDocument();
    expect(screen.getByText('ctrl · T0')).toBeInTheDocument();
  });

  it('shows the model and residual df of a covariate-only design as not meaningful yet', () => {
    renderBuilder();
    setRoleOf('donor', 'covariate');

    expect(screen.queryByText(/Model:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/residual df/i)).not.toBeInTheDocument();
  });

  it('does not nag about a missing studied factor before the user has started', () => {
    serve((_spec, check) => ({
      check: {
        ...check,
        ok: false,
        problems: [
          { code: 'no_studied_factor', msg: 'Pick at least one studied factor.', blocking: true, column: null, contrast: null },
          { code: 'duplicate_sample_id', msg: 'Sample "S3" appears twice.', blocking: false, column: null, contrast: null },
        ],
      },
    }));
    renderBuilder();

    expect(screen.queryByText('Pick at least one studied factor.')).not.toBeInTheDocument();
    expect(screen.getByText('Sample "S3" appears twice.')).toBeInTheDocument();

    // Once a column has a role, the server's word is shown.
    setRoleOf('donor', 'covariate');
    expect(screen.getByText('Pick at least one studied factor.')).toBeInTheDocument();
  });

  it('announces "Checking the design…" in a polite status region', () => {
    let pending = false;
    serve((_spec, check) => (pending ? { isChecking: true } : { check }));
    renderBuilder();
    studyTwoFactors();

    pending = true;
    choose('Reference of time', 'T6');

    const status = screen.getByText('Checking the design…').closest('[role="status"]');
    expect(status).not.toBeNull();
  });

  it('puts the problems the server found in a polite status region', () => {
    serve((_spec, check) => ({
      check: {
        ...check,
        ok: false,
        problems: [
          { code: 'single_level_factor', msg: 'Column "time" has a single level.', blocking: true, column: 'time', contrast: null },
          { code: 'small_cell', msg: 'Cell "expo · T6" has only one sample.', blocking: false, column: null, contrast: null },
        ],
      },
    }));
    renderBuilder();
    studyTwoFactors();

    const blocking = screen.getByText('Column "time" has a single level.').closest('[role="status"]');
    const warning = screen.getByText('Cell "expo · T6" has only one sample.').closest('[role="status"]');
    expect(blocking).not.toBeNull();
    // One region for the list: what is announced is the list, as it changes.
    expect(warning).toBe(blocking);
    expect(blocking).toHaveAttribute('aria-live', 'polite');
  });

  it('keeps the live region of the problems in the page while there is nothing to announce', () => {
    const { container } = renderBuilder();
    studyTwoFactors();
    // A region that appears together with its content is not announced: it must already be there.
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  describe('checking flag', () => {
    it('tells the parent when a check is on its way and when it is back', () => {
      let pending = true;
      serve((_spec, check) => (pending ? { isChecking: true } : { check }));
      const onChange = jest.fn();
      const onCheckingChange = jest.fn();
      const element = () => (
        <DesignBuilder
          projectId="p1"
          matrixDatasetId="m1"
          samplesDatasetId="s1"
          onChange={onChange}
          onCheckingChange={onCheckingChange}
        />
      );
      const { rerender } = render(element());
      expect(onCheckingChange).toHaveBeenLastCalledWith(true);

      pending = false;
      rerender(element());
      expect(onCheckingChange).toHaveBeenLastCalledWith(false);
    });

    it('says nothing twice for the same state', () => {
      const onCheckingChange = jest.fn();
      const { rerender } = render(
        <DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s1" onChange={jest.fn()} onCheckingChange={onCheckingChange} />,
      );
      const calls = onCheckingChange.mock.calls.length;
      rerender(
        <DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s1" onChange={jest.fn()} onCheckingChange={onCheckingChange} />,
      );
      expect(onCheckingChange.mock.calls.length).toBe(calls);
    });
  });

  it('starts again when the datasets change', () => {
    const { onChange, rerender } = renderBuilder();
    studyTwoFactors();
    fireEvent.click(screen.getByRole('button', { name: 'Add these contrasts' }));
    expect(lastEmitted(onChange)).not.toBeNull();

    rerender(<DesignBuilder projectId="p1" matrixDatasetId="m1" samplesDatasetId="s2" onChange={onChange} />);

    expect(screen.getByLabelText('Role of treatment')).toHaveValue('ignore');
    expect(screen.queryAllByLabelText(/^Name of contrast \d+$/)).toHaveLength(0);
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});
