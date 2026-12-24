import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MultiselectInput } from './MultiselectInput';
import { InputRow } from './InputRow';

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
  it('shows a saved value that is no longer offered, so that it can be taken out (web-933-02)', () => {
    const onChange = vi.fn();
    render(<MultiselectInput options={['x', 'y']} value={['x', 'gone']} onChange={onChange} />);
    const gone = screen.getByRole('checkbox', { name: 'gone' });
    expect(gone).toBeChecked();
    expect(gone).toHaveAccessibleDescription('“gone” is no longer offered. Take it out.');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(gone);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(['x']);
  });
  it('removes value on uncheck', () => {
    const onChange = vi.fn();
    render(<MultiselectInput options={['x', 'y']} value={['x', 'y']} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('y'));
    expect(onChange).toHaveBeenCalledWith(['x']);
  });
});

describe('MultiselectInput — a11y: no nested label when wrapped in InputRow', () => {
  it('InputRow uses role=group, not a <label>, so MultiselectInput option labels are not nested', () => {
    render(
      <InputRow label="Channels">
        <MultiselectInput options={['alpha', 'beta']} value={[]} onChange={vi.fn()} />
      </InputRow>,
    );
    // The outer container must be a group, not a label element
    const group = screen.getByRole('group');
    expect(group.tagName.toLowerCase()).not.toBe('label');

    // Each option checkbox is still accessible via its own label
    expect(screen.getByLabelText('alpha')).toBeInTheDocument();
    expect(screen.getByLabelText('beta')).toBeInTheDocument();
  });
});
