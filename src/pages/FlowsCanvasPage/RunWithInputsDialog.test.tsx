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
