import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import { DataInput } from './DataInput';

describe('DataInput', () => {
  it('renders the JSON-stringified value', () => {
    render(<DataInput value={{ a: 1 }} onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue('{\n  "a": 1\n}');
  });

  it('emits parsed JSON onBlur', () => {
    const onChange = vi.fn();
    render(<DataInput value={undefined} onChange={onChange} />);
    const ta = screen.getByRole('textbox');
    fireEvent.change(ta, { target: { value: '{"k": 1}' } });
    fireEvent.blur(ta);
    expect(onChange).toHaveBeenCalledWith({ k: 1 });
  });

  it('emits undefined on blank input', () => {
    const onChange = vi.fn();
    render(<DataInput value={{ a: 1 }} onChange={onChange} />);
    const ta = screen.getByRole('textbox');
    fireEvent.change(ta, { target: { value: '' } });
    fireEvent.blur(ta);
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('shows an error when JSON is invalid and does not call onChange', () => {
    const onChange = vi.fn();
    render(<DataInput value={undefined} onChange={onChange} />);
    const ta = screen.getByRole('textbox');
    fireEvent.change(ta, { target: { value: '{not json' } });
    fireEvent.blur(ta);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});

it('takes no text on a read-only canvas, which would keep it on screen (web-908-04)', () => {
  render(<CanvasModeProvider value="readOnly"><DataInput value={{ a: 1 }} onChange={() => {}} /></CanvasModeProvider>);
  expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
});
