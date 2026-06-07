import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi, describe } from 'vitest';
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

describe('FlowIoFieldsEditor — invalid data not persisted', () => {
  it('does NOT call onChange when a duplicate name is entered', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[
          { name: 'alpha', type: 'STRING' as never, required: false },
          { name: 'beta', type: 'STRING' as never, required: false },
        ]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    // Rename beta → alpha (creates duplicate)
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'alpha' } });
    // onChange must NOT have been called with the duplicate set
    expect(onChange).not.toHaveBeenCalled();
  });

  it('DOES call onChange after a valid rename that resolves the duplicate', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[
          { name: 'alpha', type: 'STRING' as never, required: false },
          { name: 'beta', type: 'STRING' as never, required: false },
        ]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    // First create a duplicate (should not call onChange)
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'alpha' } });
    expect(onChange).not.toHaveBeenCalled();
    // Resolve by typing a unique name
    fireEvent.change(screen.getByTestId('flow-io-name-1'), { target: { value: 'gamma' } });
    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as { name: string }[];
    expect(lastCall.map((f) => f.name)).toContain('gamma');
  });

  it('shows "Name required" error for empty name', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[{ name: 'alpha', type: 'STRING' as never, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    fireEvent.change(screen.getByTestId('flow-io-name-0'), { target: { value: '' } });
    expect(screen.getByTestId('flow-io-name-error-0')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
