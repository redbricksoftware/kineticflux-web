import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DefaultValueField } from './DefaultValueField';

describe('DefaultValueField', () => {
  // WEB-XUX-006: the label was an unassociated sibling of its native <input>
  // (no htmlFor/id).
  it('WEB-XUX-006: the input has a programmatically associated label', () => {
    render(<DefaultValueField value="" onChange={vi.fn()} />);
    const input = screen.getByLabelText('Default if missing');
    expect(input).toBeInTheDocument();
  });

  it('calls onChange with the typed value', () => {
    const onChange = vi.fn();
    render(<DefaultValueField value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Default if missing'), { target: { value: 'fallback' } });
    expect(onChange).toHaveBeenCalledWith('fallback');
  });
});
