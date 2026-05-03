import { describe, it, expect } from 'vitest';
import { inferSchemaFromSample } from './inferSchemaFromSample';

describe('inferSchemaFromSample', () => {
  it('infers scalar string', () => {
    expect(inferSchemaFromSample('hello')).toEqual({
      kind: 'scalar',
      scalarType: 'string',
      optional: false,
    });
  });

  it('infers null as optional null', () => {
    expect(inferSchemaFromSample(null)).toEqual({
      kind: 'scalar',
      scalarType: 'null',
      optional: true,
    });
  });

  it('infers object with mixed types', () => {
    expect(inferSchemaFromSample({ name: 'a', age: 7, active: true })).toEqual({
      kind: 'object',
      optional: false,
      fields: {
        name: { kind: 'scalar', scalarType: 'string', optional: false },
        age: { kind: 'scalar', scalarType: 'number', optional: false },
        active: { kind: 'scalar', scalarType: 'boolean', optional: false },
      },
    });
  });

  it('marks fields optional when value is null', () => {
    const out = inferSchemaFromSample({ name: 'a', age: null });
    expect((out as { fields: Record<string, unknown> }).fields.age).toEqual({
      kind: 'scalar',
      scalarType: 'null',
      optional: true,
    });
  });

  it('infers array of objects from first element', () => {
    expect(inferSchemaFromSample([{ sku: 'A', qty: 2 }])).toEqual({
      kind: 'array',
      optional: false,
      element: {
        kind: 'object',
        optional: false,
        fields: {
          sku: { kind: 'scalar', scalarType: 'string', optional: false },
          qty: { kind: 'scalar', scalarType: 'number', optional: false },
        },
      },
    });
  });

  it('infers array of scalars', () => {
    expect(inferSchemaFromSample([1, 2, 3])).toEqual({
      kind: 'array',
      optional: false,
      element: { kind: 'scalar', scalarType: 'number', optional: false },
    });
  });

  it('infers empty array as array of optional element', () => {
    const out = inferSchemaFromSample([]);
    expect(out.kind).toBe('array');
    expect((out as { element: { optional: boolean } }).element.optional).toBe(true);
  });
});
