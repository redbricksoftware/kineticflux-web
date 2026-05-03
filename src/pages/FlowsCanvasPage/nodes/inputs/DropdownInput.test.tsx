import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DropdownInput } from './DropdownInput';

describe('DropdownInput', () => {
  it('renders options and current value', () => {
    render(<DropdownInput options={['GET', 'POST']} value="GET" onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveValue('GET');
    expect(screen.getByRole('option', { name: 'POST' })).toBeInTheDocument();
  });
  it('emits selected value', () => {
    const onChange = vi.fn();
    render(<DropdownInput options={['GET', 'POST']} value="GET" onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'POST' } });
    expect(onChange).toHaveBeenCalledWith('POST');
  });
});
