import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { SchemaTreeDTO } from '@integrationbuilder/shared-dto';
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
    }));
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
});
