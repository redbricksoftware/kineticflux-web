import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { FlowInputTriggerConfigPanel } from './FlowInputTriggerConfigPanel';

it('writes __inputs when the inputs editor changes', () => {
  const onChange = vi.fn();
  render(<FlowInputTriggerConfigPanel data={{ __inputs: [], __outputs: [] }} onChange={onChange} />);
  fireEvent.click(screen.getAllByTestId('flow-io-add-field')[0]!);
  fireEvent.change(screen.getByTestId('flow-io-name-0'), { target: { value: 'name' } });
  expect(onChange).toHaveBeenCalledWith('__inputs', expect.arrayContaining([expect.objectContaining({ name: 'name' })]), {});
});
