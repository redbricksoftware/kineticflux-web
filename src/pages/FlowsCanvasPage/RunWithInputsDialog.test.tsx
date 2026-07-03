import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { RunWithInputsDialog } from './RunWithInputsDialog';

it('collects values and submits coerced inputs', () => {
  const onSubmit = vi.fn();
  render(<RunWithInputsDialog open fields={[{ name: 'count', type: 'NUMBER' as never, required: true }]} onSubmit={onSubmit} onClose={vi.fn()} />);
  fireEvent.change(screen.getByTestId('run-input-count'), { target: { value: '5' } });
  fireEvent.click(screen.getByTestId('run-submit'));
  expect(onSubmit).toHaveBeenCalledWith({ count: '5' }); // raw strings; svc coerces
});

it('required BOOLEAN field: submit is enabled immediately (defaults to false)', () => {
  const onSubmit = vi.fn();
  render(
    <RunWithInputsDialog
      open
      fields={[{ name: 'flag', type: 'BOOLEAN' as never, required: true }]}
      onSubmit={onSubmit}
      onClose={vi.fn()}
    />,
  );
  // Submit button must be enabled without any interaction — BOOLEAN defaults to 'false'
  // which is a non-empty string so allRequiredFilled = true
  const submitBtn = screen.getByTestId('run-submit');
  expect(submitBtn).not.toBeDisabled();

  // Clicking submit yields { flag: false }
  fireEvent.click(submitBtn);
  expect(onSubmit).toHaveBeenCalledWith({ flag: false });
});

// WEB-XUX-006: labels were rendered as unassociated siblings (no htmlFor/id) —
// getByLabelText only succeeds when the label is actually programmatically
// linked to its control.
it('WEB-XUX-006: STRING/NUMBER, ENUM, and OBJECT/ARRAY fields have a programmatically associated label', () => {
  render(
    <RunWithInputsDialog
      open
      fields={[
        { name: 'count', type: 'NUMBER' as never, required: false },
        { name: 'color', type: 'ENUM' as never, required: false, enumValues: ['red', 'blue'] },
        { name: 'payload', type: 'OBJECT' as never, required: false },
      ]}
      onSubmit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByLabelText('count')).toHaveAttribute('data-testid', 'run-input-count');
  expect(screen.getByLabelText('color')).toHaveAttribute('data-testid', 'run-input-color');
  expect(screen.getByLabelText('payload')).toHaveAttribute('data-testid', 'run-input-payload');
});
