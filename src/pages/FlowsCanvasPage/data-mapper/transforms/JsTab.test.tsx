import { act, render, screen, fireEvent } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { JsTab } from './JsTab';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import type { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';

const builtin = (op: string): TransformStepDTO => ({ kind: 'builtin', op: op as BuiltinOpENUM });
const js = (source: string): TransformStepDTO => ({ kind: 'js', source });

/** Puts the text in the code box, as typing does. */
async function type(testId: string, text: string) {
  const editor = EditorView.findFromDOM(await screen.findByTestId(testId))!;
  act(() => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } }));
}

describe('JsTab', () => {
  it('renders js steps', async () => {
    render(<JsTab scope={{ value: null }} steps={[js('return value;')]} onChange={() => {}} />);
    expect(await screen.findByTestId('js-step-0')).toHaveTextContent('return value;');
  });

  it('editing a middle JS step preserves its original index in the chain', async () => {
    // Chain: builtin[0], js[1], builtin[2], js[3]
    const steps: TransformStepDTO[] = [
      builtin('TRIM'),
      js('return value.toUpperCase();'),
      builtin('LOWERCASE'),
      js('return value.trim();'),
    ];
    const onChange = vi.fn();
    render(<JsTab scope={{ value: null }} steps={steps} onChange={onChange} />);
    // The first JS step (index 0 in jsSteps = index 1 in full chain)
    await type('js-step-0', 'return "edited";');
    const result = onChange.mock.calls[0]![0] as TransformStepDTO[];
    // Step at index 0 should still be builtin TRIM
    expect(result[0]).toMatchObject({ kind: 'builtin', op: 'TRIM' });
    // Step at index 1 (the edited JS step) should have updated source
    expect(result[1]).toMatchObject({ kind: 'js', source: 'return "edited";' });
    // Step at index 2 should still be builtin LOWERCASE
    expect(result[2]).toMatchObject({ kind: 'builtin', op: 'LOWERCASE' });
    // Step at index 3 should be unmodified js step
    expect(result[3]).toMatchObject({ kind: 'js', source: 'return value.trim();' });
  });

  it('keeps the focus while the start of the code is typed (web-040-03)', async () => {
    function Host() {
      const [steps, setSteps] = useState<TransformStepDTO[]>([js('')]);
      return <JsTab scope={{ value: null }} steps={steps} onChange={setSteps} />;
    }
    render(<Host />);
    const code = await screen.findByTestId('js-step-0');
    code.focus();
    await type('js-step-0', 'r');
    await type('js-step-0', 're');
    expect(code).toHaveFocus();
    expect(code).toHaveTextContent('re');
  });

  it('removing a middle JS step preserves surrounding steps', () => {
    const steps: TransformStepDTO[] = [
      builtin('TRIM'),
      js('return value;'),
      builtin('UPPERCASE'),
    ];
    const onChange = vi.fn();
    render(<JsTab scope={{ value: null }} steps={steps} onChange={onChange} />);
    // Click remove on the first (and only) JS step
    fireEvent.click(screen.getAllByText('Remove')[0]!);
    const result = onChange.mock.calls[0]![0] as TransformStepDTO[];
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ kind: 'builtin', op: 'TRIM' });
    expect(result[1]).toMatchObject({ kind: 'builtin', op: 'UPPERCASE' });
  });

  it('shows a syntax warning with line number for invalid JS and hides it when valid', () => {
    const { rerender } = render(<JsTab scope={{ value: null }} steps={[js('return {{{')]} onChange={() => {}} />);
    const warning = screen.getByTestId('js-step-syntax-warning-0');
    expect(warning).toHaveAttribute('role', 'status');
    expect(warning).toHaveTextContent(/syntax error near line 1/i);

    rerender(<JsTab scope={{ value: null }} steps={[js('return value;')]} onChange={() => {}} />);
    expect(screen.queryByTestId('js-step-syntax-warning-0')).not.toBeInTheDocument();
  });
});
