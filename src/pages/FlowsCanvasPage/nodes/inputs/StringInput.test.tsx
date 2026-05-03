import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StringInput } from './StringInput';

describe('StringInput', () => {
  it('renders the current value', () => {
    render(<StringInput value="hello" onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue('hello');
  });

  it('emits onChange with the new value on input', () => {
    const onChange = vi.fn();
    render(<StringInput value="" onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
    expect(onChange).toHaveBeenCalledWith('x');
  });

  it('renders empty when value is undefined', () => {
    render(<StringInput value={undefined} onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue('');
  });
});
