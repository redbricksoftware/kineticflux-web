import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { it, expect, vi, describe } from 'vitest';
import { setupI18nForTests } from '@/i18n/testUtils';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { FlowIoFieldsEditor } from './FlowIoFieldsEditor';

setupI18nForTests();

it('adds a field and rejects an invalid name', () => {
  const onChange = vi.fn();
  render(<FlowIoFieldsEditor fields={[]} onChange={onChange} />);
  fireEvent.click(screen.getByTestId('flow-io-add-field'));
  const name = screen.getByTestId('flow-io-name-0');
  fireEvent.change(name, { target: { value: '1bad' } });
  expect(screen.getByTestId('flow-io-name-error-0')).toBeInTheDocument();
});

it('flags a duplicate field name', () => {
  render(
    <FlowIoFieldsEditor
      fields={[
        { name: 'a', type: FlowIoTypeENUM.STRING, required: true },
        { name: 'a', type: FlowIoTypeENUM.STRING, required: true },
      ]}
      onChange={vi.fn()}
    />,
  );
  expect(screen.getAllByTestId(/flow-io-name-error-/).length).toBeGreaterThan(0);
});

describe('FlowIoFieldsEditor — invalid data not persisted', () => {
  it('does NOT call onChange when a duplicate name is entered', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[
          { name: 'alpha', type: FlowIoTypeENUM.STRING, required: false },
          { name: 'beta', type: FlowIoTypeENUM.STRING, required: false },
        ]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    // Rename beta → alpha (creates duplicate)
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'alpha' } });
    // onChange must NOT have been called with the duplicate set
    expect(onChange).not.toHaveBeenCalled();
  });

  it('DOES call onChange after a valid rename that resolves the duplicate', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[
          { name: 'alpha', type: FlowIoTypeENUM.STRING, required: false },
          { name: 'beta', type: FlowIoTypeENUM.STRING, required: false },
        ]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    // First create a duplicate (should not call onChange)
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'alpha' } });
    expect(onChange).not.toHaveBeenCalled();
    // Resolve by typing a unique name
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'gamma' } });
    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as { name: string }[];
    expect(lastCall.map((f) => f.name)).toContain('gamma');
  });

  it('shows "Name required" error for empty name', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[{ name: 'alpha', type: FlowIoTypeENUM.STRING, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    fireEvent.change(screen.getByTestId('flow-io-name-0'), { target: { value: '' } });
    expect(screen.getByTestId('flow-io-name-error-0')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('coerces NUMBER default to a number (web-21-F1 regression guard)', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[{ name: 'count', type: FlowIoTypeENUM.NUMBER, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    fireEvent.change(screen.getByTestId('flow-io-default-0'), { target: { value: '42' } });
    expect(onChange).toHaveBeenCalled();
    const fields = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as { default: unknown }[];
    expect(typeof fields[0]!.default).toBe('number');
    expect(fields[0]!.default).toBe(42);
  });

  it('coerces BOOLEAN default "true" to a boolean (web-21-F1 regression guard)', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[{ name: 'flag', type: FlowIoTypeENUM.BOOLEAN, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    // Type 'true' as the default
    fireEvent.change(screen.getByTestId('flow-io-default-0'), { target: { value: 'true' } });
    expect(onChange).toHaveBeenCalled();
    const fields = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as { default: unknown }[];
    expect(fields[0]!.default).toBe(true);
  });
});

describe('FlowIoFieldsEditor — typed letter by letter', () => {
  const S = FlowIoTypeENUM;
  type Field = { name: string; type: FlowIoTypeENUM; required: boolean; default?: unknown; enumValues?: string[] };
  const open = (initial: Field[]) => {
    const onChange = vi.fn();
    function Host() {
      const [fields, setFields] = useState<Field[]>(initial);
      return <FlowIoFieldsEditor fields={fields} onChange={(next, moved) => { onChange(next, moved); setFields(next); }} />;
    }
    render(<Host />);
    return { onChange, saved: () => onChange.mock.lastCall?.[0] as Field[], moved: () => onChange.mock.lastCall?.[1] as object };
  };
  const type = (testId: string, text: string) => {
    for (let i = 1; i <= text.length; i++) {
      const input = screen.getByTestId<HTMLInputElement>(testId);
      // As the browser does: the next letter is added to what the field shows.
      fireEvent.change(input, { target: { value: input.value + text[i - 1]! } });
    }
    expect(screen.getByTestId(testId)).toHaveValue(text);
  };

  it('takes several enum values, with spaces inside (web-036-02)', () => {
    const { saved } = open([{ name: 'a', type: S.ENUM, required: false }]);
    type('flow-io-enum-values-0', 'dark red,green');
    expect(saved()[0]!.enumValues).toEqual(['dark red', 'green']);
  });

  it.each([
    [S.NUMBER, '1.50', 1.5],
    [S.NUMBER, '-2', -2],
    [S.BOOLEAN, 'false', false],
    [S.OBJECT, '{"a":{}}', { a: {} }],
    [S.ARRAY, '[1,[2]]', [1, [2]]],
    [S.STRING, ' 1', ' 1'],
  ])('takes a default for %s: %s (web-036-03)', (fieldType, text, value) => {
    const { saved } = open([{ name: 'a', type: fieldType, required: false }]);
    type('flow-io-default-0', text);
    expect(saved()[0]!.default).toEqual(value);
    expect(screen.queryByTestId('flow-io-default-error-0')).toBeNull();
  });

  it('shows a stored object as it is written, and keeps it while the text is none (web-036-03)', () => {
    const { onChange, saved } = open([{ name: 'a', type: S.OBJECT, required: false, default: { b: 1 } }]);
    const input = screen.getByTestId('flow-io-default-0');
    expect(input).toHaveValue('{"b":1}');
    fireEvent.change(input, { target: { value: '{"b":1' } });
    expect(screen.getByTestId('flow-io-default-error-0')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '' } });
    expect(saved()[0]!.default).toBeUndefined();
  });

  it('does not refuse a save for a default that was stored like this, until somebody changes it', async () => {
    open([{ name: 'a', type: S.NUMBER, required: false, default: 'abc' }]);
    const input = screen.getByTestId('flow-io-default-0');
    expect(screen.getByTestId('flow-io-default-error-0')).toBeInTheDocument();
    expect(canBeSaved([document.body])).toBe(true);
    await userEvent.type(input, 'd');
    expect(canBeSaved([document.body])).toBe(false);
    await userEvent.type(input, '{backspace}');
    expect(canBeSaved([document.body])).toBe(true);
    await userEvent.clear(input);
    await userEvent.type(input, '12');
    expect(canBeSaved([document.body])).toBe(true);
  });

  it('refuses a save when the default does not fit another type that was chosen', () => {
    open([{ name: 'a', type: S.STRING, required: false, default: 'abc' }]);
    fireEvent.change(screen.getByTestId('flow-io-type-0'), { target: { value: S.NUMBER } });
    expect(canBeSaved([document.body])).toBe(false);
  });

  it('drops a default that the new type cannot have', () => {
    const { saved } = open([{ name: 'a', type: S.STRING, required: false, default: 'x' }]);
    fireEvent.change(screen.getByTestId('flow-io-type-0'), { target: { value: S.NUMBER } });
    expect(saved()).toEqual([{ name: 'a', type: S.NUMBER, required: false, default: undefined }]);
    expect(screen.getByTestId('flow-io-default-error-0')).toBeInTheDocument();
  });

  it('saves the other fields while one has no name yet, and keeps its row (web-036-04)', () => {
    const { onChange, saved } = open([{ name: 'a', type: S.STRING, required: false }, { name: 'b', type: S.STRING, required: false }]);
    fireEvent.click(screen.getByTestId('flow-io-add-field'));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('flow-io-required-0'));
    fireEvent.click(screen.getByTestId('flow-io-remove-1'));
    expect(saved()).toEqual([{ name: 'a', type: S.STRING, required: true }]);
    expect(screen.getByTestId('flow-io-name-error-1')).toBeInTheDocument();
    type('flow-io-name-1', 'c');
    expect(saved().map((f) => f.name)).toEqual(['a', 'c']);
  });

  it('keeps the old name of a field while the new one cannot be used, and says how it moved (web-036-04, web-036-05)', () => {
    const { saved, moved } = open([{ name: 'a', type: S.STRING, required: false }, { name: 'b', type: S.STRING, required: false }]);
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'a' } });
    fireEvent.click(screen.getByTestId('flow-io-required-0'));
    expect(saved().map((f) => f.name)).toEqual(['a', 'b']);
    // The name gets free, so that both move at once.
    fireEvent.change(screen.getByTestId('flow-io-name-0'), { target: { value: 'c' } });
    expect(saved().map((f) => f.name)).toEqual(['c', 'a']);
    expect(moved()).toEqual({ a: 'c', b: 'a' });
    fireEvent.click(screen.getByTestId('flow-io-remove-0'));
    expect(moved()).toEqual({ c: null });
  });

  it('shows what somebody else changed', () => {
    const view = render(<FlowIoFieldsEditor fields={[{ name: 'a', type: S.STRING, required: false }]} onChange={vi.fn()} />);
    view.rerender(<FlowIoFieldsEditor fields={[{ name: 'z', type: S.STRING, required: false }]} onChange={vi.fn()} />);
    expect(screen.getByTestId('flow-io-name-0')).toHaveValue('z');
  });
});
