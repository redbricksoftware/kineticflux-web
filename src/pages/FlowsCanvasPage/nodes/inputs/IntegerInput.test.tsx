import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { InputRow } from './InputRow';
import { IntegerInput } from './IntegerInput';

const field = () => screen.getByRole<HTMLInputElement>('spinbutton');

function Step({ stored, placeholder, onChange }: { stored?: unknown; placeholder?: string; onChange: (v?: number) => void }) {
  const [value, setValue] = useState(stored);
  return <IntegerInput value={value} placeholder={placeholder} onChange={(v) => { onChange(v); setValue(v); }} />;
}

/** Typed key by key over what is stored; what is stored then, and whether it can be saved. */
async function typeOver(stored: unknown, text: string) {
  const onChange = vi.fn();
  const { container } = render(<Step stored={stored} onChange={onChange} />);
  await userEvent.clear(field());
  if (text) await userEvent.type(field(), text);
  return { stored: onChange.mock.lastCall?.[0] as unknown, text: field().value, canBeSaved: canBeSaved([container]) };
}

describe('IntegerInput', () => {
  it.each([['42', 42], ['-5', -5], ['1e3', 1000], ['', undefined]])('stores %j', async (text, value) => {
    expect(await typeOver(7, text)).toEqual({ stored: value, text, canBeSaved: true });
  });

  it.each(['.5', '1.5', '12-', '1e', '-', 'abc'])('keeps %j as it is typed, and refuses to be saved', async (text) => {
    expect(await typeOver(7, text)).toMatchObject({ text, canBeSaved: false });
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a whole number.');
  });

  it.each(['abc', 1.5])('does not refuse %j that was stored before, until it is changed', async (stored) => {
    const { container } = render(<Step stored={stored} onChange={() => {}} />);
    expect(field()).toHaveValue(String(stored));
    expect(canBeSaved([container])).toBe(true);
    await userEvent.type(field(), 'x');
    expect(canBeSaved([container])).toBe(false);
  });

  it('has the name of its row, and says what is wrong as its description (web-931-03)', async () => {
    render(<InputRow label="Limit" required><Step stored={7} onChange={() => {}} /></InputRow>);
    expect(field()).toHaveAccessibleName('Limit');
    await userEvent.type(field(), '-');
    await userEvent.tab();
    expect(field()).toHaveAccessibleDescription('Enter a whole number.');
  });

  it.each([[7, '{ArrowUp}', 8], [0, '{ArrowDown}{ArrowDown}', -2], [undefined, '{ArrowUp}', 31], ['abc', '{ArrowUp}', undefined]])('from %j, %s stores %j', async (stored, keys, expected) => {
    const onChange = vi.fn();
    render(<Step stored={stored} placeholder="30" onChange={onChange} />);
    await userEvent.type(field(), keys);
    expect(onChange.mock.lastCall?.[0]).toBe(expected);
    if (expected !== undefined) expect(field()).toHaveValue(String(expected));
  });
});
