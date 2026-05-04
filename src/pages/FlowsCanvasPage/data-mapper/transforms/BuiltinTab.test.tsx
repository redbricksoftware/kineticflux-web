import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/dist/components/data-mapper/builtin-op.enum';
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
});
