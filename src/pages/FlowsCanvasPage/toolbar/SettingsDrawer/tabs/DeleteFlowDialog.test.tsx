import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DeleteFlowDialog } from './DeleteFlowDialog';

describe('DeleteFlowDialog', () => {
  it('disables confirm until the typed name matches exactly', () => {
    render(
      <DeleteFlowDialog
        open={true}
        onOpenChange={vi.fn()}
        flowName="My Flow"
        onConfirm={vi.fn()}
        pending={false}
      />,
    );
    const confirm = screen.getByRole('button', { name: /delete flow/i });
    expect(confirm).toBeDisabled();

    const input = screen.getByLabelText(/type the flow name/i);
    fireEvent.change(input, { target: { value: 'My Flow' } });
    expect(confirm).not.toBeDisabled();
  });

  it('requires case-sensitive match', () => {
    render(
      <DeleteFlowDialog
        open={true}
        onOpenChange={vi.fn()}
        flowName="My Flow"
        onConfirm={vi.fn()}
        pending={false}
      />,
    );
    const confirm = screen.getByRole('button', { name: /delete flow/i });
    const input = screen.getByLabelText(/type the flow name/i);
    fireEvent.change(input, { target: { value: 'my flow' } });
    expect(confirm).toBeDisabled();
  });

  it('trims leading/trailing whitespace before comparing', () => {
    render(
      <DeleteFlowDialog
        open={true}
        onOpenChange={vi.fn()}
        flowName="My Flow"
        onConfirm={vi.fn()}
        pending={false}
      />,
    );
    const confirm = screen.getByRole('button', { name: /delete flow/i });
    const input = screen.getByLabelText(/type the flow name/i);
    fireEvent.change(input, { target: { value: '  My Flow  ' } });
    expect(confirm).not.toBeDisabled();
  });

  it('calls onConfirm when confirm is clicked', () => {
    const onConfirm = vi.fn();
    render(
      <DeleteFlowDialog
        open={true}
        onOpenChange={vi.fn()}
        flowName="My Flow"
        onConfirm={onConfirm}
        pending={false}
      />,
    );
    fireEvent.change(screen.getByLabelText(/type the flow name/i), {
      target: { value: 'My Flow' },
    });
    fireEvent.click(screen.getByRole('button', { name: /delete flow/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
