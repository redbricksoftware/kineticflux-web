import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { FilterPanel } from '../FilterPanel';

describe('<FilterPanel />', () => {
  it('renders three checkboxes', () => {
    render(<FilterPanel value={[]} onChange={vi.fn()} />);
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(3);
  });

  it('reflects the checked state from value prop', () => {
    render(
      <FilterPanel
        value={[NodeTypeENUM.FLOW, NodeTypeENUM.CONNECTOR_INSTANCE]}
        onChange={vi.fn()}
      />,
    );
    const checkboxes = screen.getAllByRole('checkbox');
    const flow = checkboxes[0]!;
    const ci = checkboxes[1]!;
    const sr = checkboxes[2]!;
    expect(flow).toBeChecked();
    expect(ci).toBeChecked();
    expect(sr).not.toBeChecked();
  });

  it('calls onChange with type added when unchecked box is clicked', () => {
    const onChange = vi.fn();
    render(<FilterPanel value={[NodeTypeENUM.FLOW]} onChange={onChange} />);

    const ci = screen.getAllByRole('checkbox')[1]!;
    fireEvent.click(ci);

    expect(onChange).toHaveBeenCalledWith([
      NodeTypeENUM.FLOW,
      NodeTypeENUM.CONNECTOR_INSTANCE,
    ]);
  });

  it('calls onChange with type removed when checked box is clicked', () => {
    const onChange = vi.fn();
    render(
      <FilterPanel
        value={[NodeTypeENUM.FLOW, NodeTypeENUM.CONNECTOR_INSTANCE, NodeTypeENUM.SECRET_REF]}
        onChange={onChange}
      />,
    );

    const flow = screen.getAllByRole('checkbox')[0]!;
    fireEvent.click(flow);

    expect(onChange).toHaveBeenCalledWith([
      NodeTypeENUM.CONNECTOR_INSTANCE,
      NodeTypeENUM.SECRET_REF,
    ]);
  });

  it('renders the section heading via i18n', () => {
    render(<FilterPanel value={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Show node types')).toBeInTheDocument();
  });

  it('renders all three label texts', () => {
    render(<FilterPanel value={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Flows')).toBeInTheDocument();
    expect(screen.getByText('Connector instances')).toBeInTheDocument();
    expect(screen.getByText('Secrets')).toBeInTheDocument();
  });
});
