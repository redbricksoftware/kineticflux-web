import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { FlowIoFieldsEditor } from './FlowIoFieldsEditor';

it('adds a field and rejects an invalid name', () => {
  const onChange = vi.fn();
  render(<FlowIoFieldsEditor fields={[]} onChange={onChange} />);
  fireEvent.click(screen.getByTestId('flow-io-add-field'));
  const name = screen.getByTestId('flow-io-name-0');
  fireEvent.change(name, { target: { value: '1bad' } });
  expect(screen.getByTestId('flow-io-name-error-0')).toBeInTheDocument();
});

it('flags a duplicate field name', () => {
  render(<FlowIoFieldsEditor fields={[{ name: 'a', type: 'STRING' as never, required: true }, { name: 'a', type: 'STRING' as never, required: true }]} onChange={vi.fn()} />);
  expect(screen.getAllByTestId(/flow-io-name-error-/).length).toBeGreaterThan(0);
});
