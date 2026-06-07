import { render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
vi.mock('@xyflow/react', () => ({
  useNodes: () => ([{ id: 't', data: { componentId: 'generic.flow_input_trigger', __outputs: [{ name: 'greeting', type: 'STRING', required: true }] } }]),
}));
import { FlowReturnConfigPanel } from './FlowReturnConfigPanel';

it('mirrors trigger outputs onto __fields via onChange and lists them', () => {
  const onChange = vi.fn();
  render(<FlowReturnConfigPanel data={{}} onChange={onChange} />);
  expect(screen.getByText('greeting')).toBeInTheDocument();
  expect(onChange).toHaveBeenCalledWith('__fields', expect.arrayContaining([expect.objectContaining({ name: 'greeting' })]));
});
