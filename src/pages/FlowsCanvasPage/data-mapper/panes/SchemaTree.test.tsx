import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';
import { SchemaTree } from './SchemaTree';

describe('SchemaTree', () => {
  it('renders a leaf per field with a pip', () => {
    const schema: SchemaTreeDTO = {
      kind: 'object',
      optional: false,
      fields: {
        firstName: { kind: 'scalar', scalarType: 'string', optional: false },
        age: { kind: 'scalar', scalarType: 'number', optional: true },
      },
    };
    render(<SchemaTree side="source" schema={schema} />);
    expect(screen.getByText('firstName')).toBeInTheDocument();
    expect(screen.getByText('age')).toBeInTheDocument();
    expect(screen.getByText('number?')).toBeInTheDocument();
    expect(screen.getAllByTestId('schema-tree-source').length).toBe(1);
    expect(document.querySelectorAll('[data-mapper-pip="true"]').length).toBe(2);
  });

  it('renders pips on the LEFT for target side', () => {
    const schema: SchemaTreeDTO = {
      kind: 'object',
      optional: false,
      fields: { firstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    };
    render(<SchemaTree side="target" schema={schema} />);
    const pip = document.querySelector('[data-mapper-pip="true"]')!;
    expect(pip.getAttribute('data-side')).toBe('left');
  });

  it('renders nothing for non-object schemas', () => {
    const schema: SchemaTreeDTO = { kind: 'scalar', scalarType: 'string', optional: false };
    render(<SchemaTree side="source" schema={schema} />);
    expect(document.querySelectorAll('[data-mapper-pip="true"]').length).toBe(0);
  });
});
