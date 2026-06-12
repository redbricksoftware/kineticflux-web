import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi, describe } from 'vitest';
import { setupI18nForTests } from '@/i18n/testUtils';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { FlowIoFieldsEditor } from './FlowIoFieldsEditor';

setupI18nForTests();

it('adds a field and rejects an invalid name', () => {
  const onChange = vi.fn();
  render(<FlowIoFieldsEditor fields={[]} onChange={onChange} />);
  fireEvent.click(screen.getByTestId('flow-io-add-field'));
  const name = screen.getByTestId('flow-io-name-0');
  fireEvent.change(name, { target: { value: '1bad' } });
  expect(screen.getByTestId('flow-io-name-error-0')).toBeInTheDocument();
});

it('flags a duplicate field name', () => {
  render(
    <FlowIoFieldsEditor
      fields={[
        { name: 'a', type: FlowIoTypeENUM.STRING, required: true },
        { name: 'a', type: FlowIoTypeENUM.STRING, required: true },
      ]}
      onChange={vi.fn()}
    />,
  );
  expect(screen.getAllByTestId(/flow-io-name-error-/).length).toBeGreaterThan(0);
});

describe('FlowIoFieldsEditor — invalid data not persisted', () => {
  it('does NOT call onChange when a duplicate name is entered', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[
          { name: 'alpha', type: FlowIoTypeENUM.STRING, required: false },
          { name: 'beta', type: FlowIoTypeENUM.STRING, required: false },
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
          { name: 'alpha', type: FlowIoTypeENUM.STRING, required: false },
          { name: 'beta', type: FlowIoTypeENUM.STRING, required: false },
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
        fields={[{ name: 'alpha', type: FlowIoTypeENUM.STRING, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    fireEvent.change(screen.getByTestId('flow-io-name-0'), { target: { value: '' } });
    expect(screen.getByTestId('flow-io-name-error-0')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('coerces NUMBER default to a number (web-21-F1 regression guard)', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[{ name: 'count', type: FlowIoTypeENUM.NUMBER, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    fireEvent.change(screen.getByTestId('flow-io-default-0'), { target: { value: '42' } });
    expect(onChange).toHaveBeenCalled();
    const fields = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as { default: unknown }[];
    expect(typeof fields[0]!.default).toBe('number');
    expect(fields[0]!.default).toBe(42);
  });

  it('coerces BOOLEAN default "true" to a boolean (web-21-F1 regression guard)', () => {
    const onChange = vi.fn();
    render(
      <FlowIoFieldsEditor
        fields={[{ name: 'flag', type: FlowIoTypeENUM.BOOLEAN, required: false }]}
        onChange={onChange}
      />,
    );
    onChange.mockClear();
    // Type 'true' as the default
    fireEvent.change(screen.getByTestId('flow-io-default-0'), { target: { value: 'true' } });
    expect(onChange).toHaveBeenCalled();
    const fields = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as { default: unknown }[];
    expect(fields[0]!.default).toBe(true);
  });
});
