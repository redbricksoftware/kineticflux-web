import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { TargetSchemaEditor } from './TargetSchemaEditor';

const baseSchema: SchemaTreeDTO = {
  kind: 'object', optional: false,
  fields: {
    Name: { kind: 'scalar', scalarType: 'string', optional: false },
  },
};

describe('TargetSchemaEditor', () => {
  it('adds a new field', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    fireEvent.click(screen.getByText(/Add field/));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      fields: expect.objectContaining({ Name: expect.anything(), newField: expect.anything() }),
    }));
  });

  it('removes a field', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Remove Name'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      fields: {},
    }), { from: '$.Name', to: null });
  });

  it('toggles optional', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      fields: expect.objectContaining({
        Name: expect.objectContaining({ optional: true }),
      }),
    }));
  });

  it('shows placeholder for non-object schemas', () => {
    render(<TargetSchemaEditor
      schema={{ kind: 'scalar', scalarType: 'string', optional: false }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText(/must be an object in Phase 1/)).toBeInTheDocument();
  });

  it('renames a field and parent re-renders show new name', () => {
    let schema: SchemaTreeDTO = {
      kind: 'object', optional: false,
      fields: {
        Name: { kind: 'scalar', scalarType: 'string', optional: false },
      },
    };
    const onChange = vi.fn((next: SchemaTreeDTO) => { schema = next; });
    const { rerender } = render(<TargetSchemaEditor schema={schema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'FirstName' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({ FirstName: expect.anything() }),
      }),
      { from: '$.Name', to: '$.FirstName' },
    );
    rerender(<TargetSchemaEditor schema={schema} onChange={onChange} />);
    expect((screen.getByTestId('field-name-FirstName') as HTMLInputElement).value).toBe('FirstName');
  });

  it('rejects rename to empty string and resets input', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('Name');
  });

  it('rejects rename collision and resets input', () => {
    const onChange = vi.fn();
    const collidingSchema: SchemaTreeDTO = {
      kind: 'object', optional: false,
      fields: {
        Name: { kind: 'scalar', scalarType: 'string', optional: false },
        Email: { kind: 'scalar', scalarType: 'string', optional: false },
      },
    };
    render(<TargetSchemaEditor schema={collidingSchema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Email' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('Name');
  });

  // WEB-XUX-006: Checkbox is a Headless UI ARIA widget, not a native <input> —
  // wrapping it in a bare <label> gave it no real accessible name. Field+Label
  // wires it via Headless UI's own context.
  it('WEB-XUX-006: the optional checkbox has a programmatically associated accessible name', () => {
    render(<TargetSchemaEditor schema={baseSchema} onChange={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: 'optional' })).toBeInTheDocument();
  });

  it('renders a left-side pip per field for canvas drag-to-target', () => {
    render(<TargetSchemaEditor schema={baseSchema} onChange={vi.fn()} />);
    const pip = document.querySelector('[data-mapper-pip="true"]');
    expect(pip).not.toBeNull();
    expect(pip!.getAttribute('data-side')).toBe('left');
    expect(pip!.getAttribute('data-field-path')).toBe('$.Name');
  });

  it('tells the lines of a renamed or removed field its path, whatever the name (shared-dto-003-03)', () => {
    const field = { kind: 'scalar', scalarType: 'string', optional: false } as const;
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={{ kind: 'object', optional: false, fields: { 'first-name': field } }} onChange={onChange} />);
    const input = screen.getByTestId('field-name-first-name');
    fireEvent.change(input, { target: { value: 'first name' } });
    fireEvent.blur(input);
    expect(onChange.mock.lastCall![1]).toEqual({ from: "$['first-name']", to: "$['first name']" });
    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    expect(onChange.mock.lastCall![1]).toEqual({ from: "$['first-name']", to: null });
  });

  it('offers no line for a field whose path a run cannot read, and says why (web-909-02)', () => {
    const field = { kind: 'scalar', scalarType: 'string', optional: false } as const;
    const schema: SchemaTreeDTO = { kind: 'object', optional: false, fields: { ok: field, 'first-name': field, "it's": field, 'a{b}': field, constructor: field } };
    render(<TargetSchemaEditor schema={schema} onChange={vi.fn()} />);
    expect([...document.querySelectorAll('[data-mapper-pip]')].map((p) => p.getAttribute('data-field-path'))).toEqual(['$.ok', "$['first-name']", "$['it\\'s']"]);
    expect(screen.getByText(/cannot be used here/)).toHaveTextContent(/: a\{b\}, constructor$/);
  });

  it('commits a valid typed rename immediately without waiting for Enter or blur', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'greeting' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({ greeting: expect.anything() }),
      }),
      { from: '$.Name', to: '$.greeting' },
    );
    expect(input.closest('[data-slot="control"]')).toHaveClass('min-w-[8rem]');
  });

  it('restores the original name on blur and shows an inline error when typing a duplicate letter by letter', () => {
    let schema: SchemaTreeDTO = {
      kind: 'object', optional: false,
      fields: {
        Name: { kind: 'scalar', scalarType: 'string', optional: false },
        amount: { kind: 'scalar', scalarType: 'number', optional: false },
      },
    };
    const onChange = vi.fn((next: SchemaTreeDTO) => { schema = next; });
    const { rerender } = render(<TargetSchemaEditor schema={schema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.focus(input);

    for (const prefix of ['a', 'am', 'amo', 'amou', 'amoun', 'amount']) {
      fireEvent.change(input, { target: { value: prefix } });
      rerender(<TargetSchemaEditor schema={schema} onChange={onChange} />);
    }

    expect(screen.getByRole('alert')).toHaveTextContent('A field named "amount" already exists.');
    expect(input).toHaveAttribute('aria-invalid', 'true');

    fireEvent.blur(input);
    rerender(<TargetSchemaEditor schema={schema} onChange={onChange} />);

    expect(Object.keys((schema as Extract<SchemaTreeDTO, { kind: 'object' }>).fields)).toEqual(['Name', 'amount']);
    expect((screen.getByTestId('field-name-Name') as HTMLInputElement).value).toBe('Name');
    expect(screen.getByRole('alert')).toHaveTextContent('A field named "amount" already exists.');
  });

  it('shows an inline error and restores the prior name for reserved names like constructor', () => {
    let schema: SchemaTreeDTO = { ...baseSchema };
    const onChange = vi.fn((next: SchemaTreeDTO) => { schema = next; });
    const { rerender } = render(<TargetSchemaEditor schema={schema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'constructor' } });

    expect(screen.getByRole('alert')).toHaveTextContent('"constructor" cannot be used as a field name.');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(input);
    rerender(<TargetSchemaEditor schema={schema} onChange={onChange} />);
    expect((screen.getByTestId('field-name-Name') as HTMLInputElement).value).toBe('Name');
    expect(screen.getByRole('alert')).toHaveTextContent('"constructor" cannot be used as a field name.');
  });

  it('allows inherited Object.prototype names like toString because collisions use Object.hasOwn', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'toString' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({ toString: expect.anything() }),
      }),
      { from: '$.Name', to: '$.toString' },
    );
  });

  it('shows an inline empty-name error and restores the prior name on blur', () => {
    const onChange = vi.fn();
    render(<TargetSchemaEditor schema={baseSchema} onChange={onChange} />);
    const input = screen.getByTestId('field-name-Name') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Field name cannot be empty.');
    fireEvent.blur(input);
    expect(input.value).toBe('Name');
    expect(screen.getByRole('alert')).toHaveTextContent('Field name cannot be empty.');
    expect(onChange).not.toHaveBeenCalled();
  });
});
