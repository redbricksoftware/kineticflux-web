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

it('leaves out what was left blank: svc then takes the default, or none (web-046-02)', () => {
  const onSubmit = vi.fn();
  const fields = ['STRING', 'NUMBER', 'ENUM', 'OBJECT', 'ARRAY'].map((type) => ({ name: type, type: type as never, required: false, enumValues: ['a'] }));
  render(<RunWithInputsDialog open fields={fields} onSubmit={onSubmit} onClose={vi.fn()} />);
  fireEvent.click(screen.getByTestId('run-submit'));
  expect(onSubmit).toHaveBeenCalledWith({});
});

it('starts with the declared defaults, which can be changed (web-046-02)', () => {
  const onSubmit = vi.fn();
  const field = (type: string, value: unknown) => ({ name: type, type: type as never, required: true, default: value, enumValues: ['a', 'b'] });
  render(
    <RunWithInputsDialog
      open
      fields={[field('STRING', 'hi'), field('NUMBER', 0), field('ENUM', 'b'), field('OBJECT', { x: 1 }), field('BOOLEAN', true)]}
      onSubmit={onSubmit}
      onClose={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByTestId('run-input-STRING'), { target: { value: 'ho' } });
  fireEvent.click(screen.getByTestId('run-submit'));
  expect(onSubmit).toHaveBeenCalledWith({ STRING: 'ho', NUMBER: '0', ENUM: 'b', OBJECT: { x: 1 }, BOOLEAN: true });
});

it('blocks invalid NUMBER input inline before submit', () => {
  const onSubmit = vi.fn();
  render(
    <RunWithInputsDialog
      open
      fields={[{ name: 'count', type: 'NUMBER' as never, required: true }]}
      onSubmit={onSubmit}
      onClose={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByTestId('run-input-count'), { target: { value: 'abc' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid number.');
  expect(screen.getByTestId('run-submit')).toBeDisabled();
  fireEvent.click(screen.getByTestId('run-submit'));
  expect(onSubmit).not.toHaveBeenCalled();
});

it('keeps dialog open with typed values and shows banner when submit rejects (e.g. 422)', async () => {
  const onClose = vi.fn();
  const onSubmit = vi.fn().mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 422, data: { message: 'count must be positive' } },
  });
  render(
    <RunWithInputsDialog
      open
      fields={[{ name: 'count', type: 'NUMBER' as never, required: true }]}
      onSubmit={onSubmit}
      onClose={onClose}
    />,
  );
  fireEvent.change(screen.getByTestId('run-input-count'), { target: { value: '-1' } });
  fireEvent.click(screen.getByTestId('run-submit'));
  expect(await screen.findByRole('alert')).toHaveTextContent('count must be positive');
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByTestId('run-input-count')).toHaveValue('-1');
});
