import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MultilineStringInput } from './MultilineStringInput';

describe('MultilineStringInput', () => {
  it('renders the value in a textarea', () => {
    render(<MultilineStringInput value={'a\nb'} onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue('a\nb');
  });

  it('emits onChange on input', () => {
    const onChange = vi.fn();
    render(<MultilineStringInput value="" onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'multi\nline' } });
    expect(onChange).toHaveBeenCalledWith('multi\nline');
  });
});
