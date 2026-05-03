import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BooleanInput } from './BooleanInput';

describe('BooleanInput', () => {
  it('renders unchecked when value is false/undefined', () => {
    render(<BooleanInput value={false} onChange={vi.fn()} />);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });
  it('renders checked when value is true', () => {
    render(<BooleanInput value={true} onChange={vi.fn()} />);
    expect(screen.getByRole('checkbox')).toBeChecked();
  });
  it('emits boolean on toggle', () => {
    const onChange = vi.fn();
    render(<BooleanInput value={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
