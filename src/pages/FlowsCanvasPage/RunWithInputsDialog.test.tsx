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
