import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';
import { BuiltinTab } from './BuiltinTab';

describe('BuiltinTab', () => {
  it('adds a built-in step', () => {
    const onChange = vi.fn();
    render(<BuiltinTab initialValue="  hi  " recordSource={{}} steps={[]} onChange={onChange} />);
    fireEvent.click(screen.getByText(/Add step/));
    fireEvent.click(screen.getByText('TRIM'));
    expect(onChange).toHaveBeenCalledWith([{ kind: 'builtin', op: BuiltinOpENUM.TRIM, args: undefined }]);
  });
  it('removes a step', () => {
    const onChange = vi.fn();
    render(<BuiltinTab
      initialValue="  hi  "
      recordSource={{}}
      steps={[{ kind: 'builtin', op: BuiltinOpENUM.TRIM }]}
      onChange={onChange}
    />);
    fireEvent.click(screen.getByLabelText('Remove step 1'));
    expect(onChange).toHaveBeenCalledWith([]);
  });
  it('shows preview values per step', () => {
    render(<BuiltinTab
      initialValue="  hi  "
      recordSource={{}}
      steps={[
        { kind: 'builtin', op: BuiltinOpENUM.TRIM },
        { kind: 'builtin', op: BuiltinOpENUM.UPPERCASE },
      ]}
      onChange={vi.fn()}
    />);
    expect(screen.getByText(/"HI"/)).toBeInTheDocument();
  });

  it('takes an optional format for PARSE_DATE, and the preview reads the date by it (runner-009-11)', () => {
    const onChange = vi.fn();
    const step = { kind: 'builtin' as const, op: BuiltinOpENUM.PARSE_DATE };
    const { rerender } = render(<BuiltinTab initialValue="03/05/2026" recordSource={{}} steps={[step]} onChange={onChange} />);
    const box = screen.getByRole('textbox', { name: /^Format of the date, optional/ });
    fireEvent.change(box, { target: { value: 'DD/MM/YYYY' } });
    const withFormat = { ...step, args: { format: 'DD/MM/YYYY' } };
    expect(onChange).toHaveBeenLastCalledWith([withFormat]);

    rerender(<BuiltinTab initialValue="03/05/2026" recordSource={{}} steps={[withFormat]} onChange={onChange} />);
    expect(screen.getByText(/"2026-05-03T00:00:00.000Z"/)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...step, args: undefined }]);
  });
});
