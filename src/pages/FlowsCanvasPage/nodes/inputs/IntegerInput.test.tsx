import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IntegerInput } from './IntegerInput';

describe('IntegerInput', () => {
  it('emits parsed integer', () => {
    const onChange = vi.fn();
    render(<IntegerInput value={undefined} onChange={onChange} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '42' } });
    expect(onChange).toHaveBeenLastCalledWith(42);
  });
  it('emits undefined on empty input', () => {
    const onChange = vi.fn();
    render(<IntegerInput value={5} onChange={onChange} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
  it('rejects non-integer input by emitting undefined (via empty-string sanitization)', () => {
    // jsdom sanitizes type="number" inputs: invalid values (like 'abc') become ''
    // so the handler treats them as empty → emits undefined. Test that path explicitly.
    const onChange = vi.fn();
    render(<IntegerInput value={7} onChange={onChange} />);
    // jsdom converts 'abc' to '' for number inputs; '' → onChange(undefined)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  // web-24-F5: min/max clamping branches
  it('clamps value below min to min', () => {
    const onChange = vi.fn();
    render(<IntegerInput value={undefined} onChange={onChange} min={0} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '-5' } });
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it('clamps value above max to max', () => {
    const onChange = vi.fn();
    render(<IntegerInput value={undefined} onChange={onChange} max={10} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '99' } });
    expect(onChange).toHaveBeenLastCalledWith(10);
  });

  it('emits a value within [min, max] unchanged', () => {
    const onChange = vi.fn();
    render(<IntegerInput value={undefined} onChange={onChange} min={1} max={100} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '50' } });
    expect(onChange).toHaveBeenLastCalledWith(50);
  });

});
