import { useState } from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { JsonSchemaInputDTO } from '@kineticflux/shared-dto/components/llm-extract/json-schema-input.dto';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import { JsonSchemaInput } from './JsonSchemaInput';

const def: JsonSchemaInputDTO = {
  type: InputTypeENUM.JSON_SCHEMA,
  name: 'schema',
  displayName: 'Schema',
};

/**
 * Mirrors production wiring (NodeInputForm): the parent stores the committed
 * value and feeds it back as the `value` prop. WEB-BUG-010's render-phase
 * resync only behaves correctly when the parent actually reflects onChange —
 * an isolated static-prop harness would not exercise the real commit path.
 */
function Harness({ initial, spy }: { initial: object; spy?: (v: object) => void }) {
  const [value, setValue] = useState<object>(initial);
  return (
    <JsonSchemaInput
      input={def}
      value={value}
      onChange={(v) => {
        spy?.(v);
        setValue(v);
      }}
    />
  );
}

/** On the canvas card the value comes back later than the render of the change (web-907-01). */
function LateHarness({ initial, spy }: { initial: object; spy?: (v: object) => void }) {
  const [value, setValue] = useState<object>(initial);
  return <JsonSchemaInput input={def} value={value} onChange={(v) => { spy?.(v); setTimeout(() => setValue(v), 10); }} />;
}

function rawTextbox(): HTMLTextAreaElement {
  return screen.getByRole('textbox') as HTMLTextAreaElement;
}

describe('JsonSchemaInput — Raw tab (WEB-BUG-010)', () => {
  it('persists every keystroke while hand-typing a valid schema char-by-char', () => {
    const spy = vi.fn();
    render(<Harness initial={{}} spy={spy} />);
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));

    // Cumulative keystrokes from `{` to a complete valid schema. Every prefix
    // except the last is invalid JSON (transient-invalid intermediate states).
    const keystrokes = ['{', '{"', '{"a', '{"a"', '{"a":', '{"a":1', '{"a":1}'];
    for (const typed of keystrokes) {
      fireEvent.change(rawTextbox(), { target: { value: typed } });
      // The render-phase resync must NOT clobber in-progress typing: the
      // textarea shows exactly what was typed, even mid-edit while invalid.
      expect(rawTextbox()).toHaveValue(typed);
    }

    // Only the final valid state commits upstream.
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith({ a: 1 });
  });

  it('does not commit invalid intermediate states to value', () => {
    const spy = vi.fn();
    render(<Harness initial={{}} spy={spy} />);
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));

    fireEvent.change(rawTextbox(), { target: { value: '{"bad' } });
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(rawTextbox()).toHaveValue('{"bad');
  });

  it('paste and hand-type produce the same committed value (parity)', () => {
    // Hand-typed, char-by-char.
    const typeSpy = vi.fn();
    const { unmount } = render(<Harness initial={{}} spy={typeSpy} />);
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));
    for (const typed of ['{', '{"', '{"k', '{"k"', '{"k":', '{"k":2', '{"k":2}']) {
      fireEvent.change(rawTextbox(), { target: { value: typed } });
    }
    const typedCommit = typeSpy.mock.calls.at(-1)?.[0];
    unmount();

    // Pasted in one shot.
    const pasteSpy = vi.fn();
    render(<Harness initial={{}} spy={pasteSpy} />);
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));
    fireEvent.change(rawTextbox(), { target: { value: '{"k":2}' } });
    const pastedCommit = pasteSpy.mock.calls.at(-1)?.[0];

    expect(typedCommit).toEqual({ k: 2 });
    expect(pastedCommit).toEqual(typedCommit);
  });

  it('accepts pretty / multi-line valid JSON without reverting formatting', () => {
    const spy = vi.fn();
    render(<Harness initial={{}} spy={spy} />);
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));

    const pretty = '{\n  "a": 1\n}';
    fireEvent.change(rawTextbox(), { target: { value: pretty } });
    // The user's exact formatting survives (no compact-serialization revert).
    expect(rawTextbox()).toHaveValue(pretty);
    expect(spy).toHaveBeenLastCalledWith({ a: 1 });
  });

  it('forces the Raw tab open for non-representable schemas and keeps it editable', () => {
    const spy = vi.fn();
    // `oneOf` cannot be represented in the visual builder → visualLocked.
    render(<Harness initial={{ oneOf: [{ type: 'string' }] }} spy={spy} />);

    // Visual tab is disabled; Raw editor is shown and usable.
    expect(screen.getByRole('tab', { name: /visual/i })).toBeDisabled();
    const ta = rawTextbox();
    expect(ta).not.toBeDisabled();

    // Editing the forced-Raw editor char-by-char persists and commits.
    for (const typed of ['{', '{"', '{"x', '{"x"', '{"x":', '{"x":true', '{"x":true}']) {
      fireEvent.change(rawTextbox(), { target: { value: typed } });
      expect(rawTextbox()).toHaveValue(typed);
    }
    expect(spy).toHaveBeenLastCalledWith({ x: true });
  });

  it.each([
    ['enum', { type: 'object', properties: { a: { type: 'string', enum: ['x'] } } }],
    ['additionalProperties', { type: 'object', properties: {}, additionalProperties: false }],
    ['a description of the whole', { type: 'object', description: 'd', properties: {} }],
    ['lists of objects', { type: 'object', properties: { a: { type: 'array', items: { type: 'object', properties: { b: { type: 'string' } } } } } }],
    ['a field without a type', { type: 'object', properties: { a: {} } }],
    ['a plain map, as Pub/Sub takes it', { source: 'kineticflux' }],
  ])('shows a schema with %s as text, since the rows would lose it (web-044-03)', (_what, schema) => {
    render(<Harness initial={schema} />);
    expect(screen.getByRole('tab', { name: /visual/i })).toBeDisabled();
    expect(rawTextbox().value).toBe(JSON.stringify(schema, null, 2));
  });

  it.each([
    [{}],
    [{ type: 'object' }],
    [{ required: ['b', 'a'], properties: { a: { description: 'd', type: 'array', items: { type: 'number' } }, b: { type: 'object', properties: { c: { type: 'string' } }, required: ['c'] } }, type: 'object' }],
    [{ type: 'object', properties: { a: { type: 'string', description: '' } }, required: [] }],
  ])('shows %j as rows', (schema) => {
    render(<Harness initial={schema} />);
    expect(screen.getByRole('tab', { name: /visual/i })).toBeEnabled();
  });

  it('resyncs the displayed text when the external value prop changes', () => {
    // Direct render (no in-progress typing) — a real external prop change must
    // still update the field, so the resync must NOT be removed by the fix.
    const { rerender } = render(
      <JsonSchemaInput input={def} value={{ a: 1 }} onChange={vi.fn()} />,
    );
    // Switch to raw to observe the serialized text.
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));
    expect(rawTextbox()).toHaveValue('{\n  "a": 1\n}');

    rerender(<JsonSchemaInput input={def} value={{ b: 2 }} onChange={vi.fn()} />);
    expect(rawTextbox()).toHaveValue('{\n  "b": 2\n}');
  });
});

describe.each([['at once', Harness], ['later', LateHarness]])('JsonSchemaInput — Visual tab, with the value back %s (web-044-01, web-907-01)', (_when, Harness) => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const back = () => act(() => void vi.runAllTimers());
  const names = () => screen.queryAllByPlaceholderText(/name/i) as HTMLInputElement[];
  const add = () => fireEvent.click(screen.getByRole('button', { name: /add field/i }));

  it('adds fields and commits those that have a name', () => {
    const spy = vi.fn();
    render(<Harness initial={{}} spy={spy} />);
    add();
    expect(names()).toHaveLength(1);
    back();
    expect(names()).toHaveLength(1);
    fireEvent.change(names()[0]!, { target: { value: 'total' } });
    add();
    back();
    expect(names().map((n) => n.value)).toEqual(['total', '']);
    expect(spy).toHaveBeenLastCalledWith({ type: 'object', properties: { total: { type: 'string' } } });
  });

  it('keeps a field whose name is emptied to type another, with its other settings', () => {
    const spy = vi.fn();
    render(<Harness initial={{ type: 'object', properties: { a: { type: 'integer' }, b: { type: 'string' } } }} spy={spy} />);
    fireEvent.change(names()[0]!, { target: { value: '' } });
    back();
    expect(names().map((n) => n.value)).toEqual(['', 'b']);
    fireEvent.change(names()[0]!, { target: { value: 'c' } });
    expect(spy).toHaveBeenLastCalledWith({ type: 'object', properties: { c: { type: 'integer' }, b: { type: 'string' } } });
  });

  it('keeps both fields while one has the name of the other on the way to its own (web-044-04)', () => {
    const spy = vi.fn();
    render(<Harness initial={{ type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } }} spy={spy} />);
    fireEvent.change(names()[1]!, { target: { value: 'id' } });
    back();
    expect(spy).toHaveBeenLastCalledWith({ type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(names().map((n) => n.value)).toEqual(['id', 'id']);
    fireEvent.change(names()[1]!, { target: { value: 'id_number' } });
    back();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(spy).toHaveBeenLastCalledWith({ type: 'object', properties: { id: { type: 'integer' }, id_number: { type: 'string' } } });
  });

  it('keeps what is typed while an earlier value comes back', () => {
    render(<Harness initial={{}} />);
    add();
    fireEvent.change(names()[0]!, { target: { value: 't' } });
    act(() => void vi.advanceTimersByTime(5));
    fireEvent.change(names()[0]!, { target: { value: 'to' } });
    act(() => void vi.advanceTimersByTime(6)); // 't' is back, 'to' is not
    expect(names().map((n) => n.value)).toEqual(['to']);
    back();
    expect(names().map((n) => n.value)).toEqual(['to']);
  });

  it('removes a field', () => {
    const spy = vi.fn();
    render(<Harness initial={{ type: 'object', properties: { a: { type: 'string' } } }} spy={spy} />);
    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    expect(names()).toHaveLength(0);
    expect(spy).toHaveBeenLastCalledWith({ type: 'object', properties: {} });
  });

  it('shows a value that comes from elsewhere', () => {
    const at = (name: string) => <JsonSchemaInput input={def} value={{ type: 'object', properties: { [name]: { type: 'string' } } }} onChange={vi.fn()} />;
    const { rerender } = render(at('a'));
    rerender(at('z'));
    expect(names().map((n) => n.value)).toEqual(['z']);
  });

  it('goes back to an earlier value, as an undo does', () => {
    const at = (value: object) => <JsonSchemaInput input={def} value={value} onChange={vi.fn()} />;
    const a = { type: 'object', properties: { a: { type: 'string' } } };
    const ab = { type: 'object', properties: { ab: { type: 'string' } } };
    const { rerender } = render(at(a));
    fireEvent.change(names()[0]!, { target: { value: 'ab' } });
    rerender(at(ab));
    rerender(at(a));
    expect(names().map((n) => n.value)).toEqual(['a']);
  });
});

describe('JsonSchemaInput — Visual tab, whose own values are not taken for others', () => {
  const schema = (name: string) => ({ type: 'object', properties: { [name]: { type: 'string' } } });
  const at = (name: string) => <JsonSchemaInput input={def} value={schema(name)} onChange={vi.fn()} />;
  const names = () => (screen.getAllByPlaceholderText(/name/i) as HTMLInputElement[]).map((n) => n.value);
  const type = (value: string) => fireEvent.change(screen.getByPlaceholderText(/name/i), { target: { value } });

  it('shows a value typed earlier when it comes again from elsewhere (web-908-06)', () => {
    const { rerender } = render(at('a'));
    type('ab');
    type('abc');
    rerender(at('ab'));
    rerender(at('abc'));
    expect(names()).toEqual(['abc']);
    rerender(at('ab'));
    expect(names()).toEqual(['ab']);
  });

  it('does so too after another value has overtaken the typed one (web-908-04)', () => {
    const { rerender } = render(at('a'));
    type('ab');
    rerender(at('x'));
    expect(names()).toEqual(['x']);
    rerender(at('ab'));
    expect(names()).toEqual(['ab']);
  });
});

describe('JsonSchemaInput on a read-only canvas (web-908-04)', () => {
  it('can be read in both tabs, and takes no text', () => {
    render(
      <CanvasModeProvider value="readOnly">
        <JsonSchemaInput input={def} value={{ type: 'object', properties: { a: { type: 'string' } } }} onChange={vi.fn()} />
      </CanvasModeProvider>,
    );
    for (const control of [...screen.getAllByRole('textbox'), screen.getByRole('checkbox'), screen.getByRole('combobox'), screen.getByRole('button', { name: /add field/i }), screen.getByRole('button', { name: /remove/i })]) {
      expect(control).toBeDisabled();
    }
    fireEvent.click(screen.getByRole('tab', { name: /raw/i }));
    expect(rawTextbox()).toHaveAttribute('readonly');
    expect(rawTextbox().value).toContain('"a"');
  });
});
