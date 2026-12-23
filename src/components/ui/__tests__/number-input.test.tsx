import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberInput, readNumber } from '..';

const field = () => screen.getByRole<HTMLInputElement>('textbox');

/** A form whose state is what the field says. */
function Form({ initial, onChange, ...limits }: { initial?: number; onChange?: (v?: number) => void; whole?: boolean; min?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return <NumberInput {...limits} value={value} onChange={(v) => { onChange?.(v); setValue(v); }} />;
}

describe('readNumber', () => {
  it.each([
    ['', undefined], ['  ', undefined], ['7', 7], [' -5 ', -5], ['1e3', 1000], ['.5', 0.5], ['1.', 1], ['-0', 0],
    ['-', NaN], ['1e', NaN], ['12-', NaN], ['1,5', NaN], ['0x10', NaN], ['Infinity', NaN], ['1e999', NaN],
  ])('%j is %j', (text, value) => {
    expect(readNumber(text)).toBe(value);
  });

  it('takes only what is within the limits, and a whole number only as large as it can be stored', () => {
    expect(readNumber('1.5', { whole: true })).toBeNaN();
    expect(readNumber('9007199254740993', { whole: true })).toBeNaN();
    expect([readNumber('0', { min: 1 }), readNumber('1', { min: 1 }), readNumber('10', { max: 10 }), readNumber('11', { max: 10 })]).toEqual([NaN, 1, 10, NaN]);
  });
});

describe('NumberInput', () => {
  it.each([['-5', -5], ['1e3', 1000], ['.5', 0.5], ['0.05', 0.05], ['10', 10]])('is %s when it is typed key by key over a 7', async (text, value) => {
    const onChange = vi.fn();
    render(<Form initial={7} onChange={onChange} />);
    await userEvent.clear(field());
    await userEvent.type(field(), text);
    expect(field()).toHaveValue(text);
    expect(onChange).toHaveBeenLastCalledWith(value);
    await userEvent.tab();
    expect(field()).toHaveValue(String(value));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells NaN for text that is no number, keeps the text, and says so when it is left', async () => {
    const onChange = vi.fn();
    render(<Form initial={7} onChange={onChange} />);
    await userEvent.type(field(), '-');
    expect(onChange).toHaveBeenLastCalledWith(NaN);
    expect(field().validity.customError).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.tab();
    expect(field()).toHaveValue('7-');
    expect(screen.getByRole('alert')).toHaveTextContent('This is not a number.');
    await userEvent.type(field(), '{backspace}');
    expect(field().validity.valid).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(7);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [{ whole: true }, 'Enter a whole number.'],
    [{ whole: true, min: 1 }, 'Enter a whole number of at least 1.'],
    [{ whole: true, min: 1, max: 10 }, 'Enter a whole number from 1 to 10.'],
  ])('says what it takes with %j', async (limits, text) => {
    render(<Form {...limits} />);
    await userEvent.type(field(), '0.5');
    await userEvent.tab();
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });

  it('shows another value that comes in, and not the same one in another spelling', async () => {
    const { rerender } = render(<NumberInput value={7} onChange={() => {}} />);
    await userEvent.type(field(), '.0');
    rerender(<NumberInput value={7} onChange={() => {}} />);
    expect(field()).toHaveValue('7.0');
    rerender(<NumberInput value={8} onChange={() => {}} />);
    expect(field()).toHaveValue('8');
  });
});
