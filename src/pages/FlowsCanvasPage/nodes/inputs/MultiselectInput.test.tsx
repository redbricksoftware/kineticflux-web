import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MultiselectInput } from './MultiselectInput';

describe('MultiselectInput', () => {
  it('renders one checkbox per option, checks selected', () => {
    render(<MultiselectInput options={['x', 'y']} value={['x']} onChange={vi.fn()} />);
    expect(screen.getByLabelText('x')).toBeChecked();
    expect(screen.getByLabelText('y')).not.toBeChecked();
  });
  it('emits next array on toggle', () => {
    const onChange = vi.fn();
    render(<MultiselectInput options={['x', 'y']} value={['x']} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('y'));
    expect(onChange).toHaveBeenCalledWith(['x', 'y']);
  });
  it('removes value on uncheck', () => {
    const onChange = vi.fn();
    render(<MultiselectInput options={['x', 'y']} value={['x', 'y']} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('y'));
    expect(onChange).toHaveBeenCalledWith(['x']);
  });
});
