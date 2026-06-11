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

  // R3 finding #1: guard length > 0 before inferring from first element
  it('handles sparse array (first element undefined) gracefully', () => {
    const arr = new Array(3) as unknown[];  // sparse: slots are undefined
    const out = inferSchemaFromSample(arr);
    expect(out.kind).toBe('array');
    // Sparse arrays have length > 0, but the first element is undefined.
    // Must not produce an invalid scalarType — should degrade to a null scalar.
    if (out.kind === 'array') {
      expect(['null', 'string', 'number', 'boolean', 'object', 'array']).toContain(
        out.element.kind === 'scalar' ? out.element.scalarType : out.element.kind,
      );
    }
  });

  it('handles non-JSON typeof values (function, symbol) safely', () => {
    // Should produce a scalar with a safe (degraded to null) scalarType, not crash
    const outFn = inferSchemaFromSample(() => {});
    expect(outFn.kind).toBe('scalar');
    // 'function' is not a valid SchemaScalarType — must be clamped to 'null'
    expect((outFn as { kind: 'scalar'; scalarType: string }).scalarType).toBe('null');

    const sym = Symbol('x');
    const outSym = inferSchemaFromSample(sym as unknown);
    expect(outSym.kind).toBe('scalar');
    expect((outSym as { kind: 'scalar'; scalarType: string }).scalarType).toBe('null');
  });

  it('silently omits __proto__ key and does not corrupt prototype chain (web-22-F1)', () => {
    // JSON.parse can legitimately produce an object with an own __proto__ key.
    // Bracket-assigning it mutates the prototype chain instead of creating a field.
    const parsed = JSON.parse('{"__proto__": {"injected": true}, "normal": "a"}') as Record<string, unknown>;
    const out = inferSchemaFromSample(parsed);
    expect(out.kind).toBe('object');
    if (out.kind === 'object') {
      // __proto__ must NOT appear as an inferred field
      expect(Object.prototype.hasOwnProperty.call(out.fields, '__proto__')).toBe(false);
      // normal field must still be inferred
      expect(out.fields.normal).toEqual({ kind: 'scalar', scalarType: 'string', optional: false });
      // The prototype chain of the fields object must not have been corrupted
      expect(Object.getPrototypeOf(out.fields)).toBeNull();
    }
  });

  it('handles array-of-undefined — useUpstreamSourceSync sparse path', () => {
    // Array whose first element is undefined (simulates empty upstream payload)
    const out = inferSchemaFromSample([undefined]);
    expect(out.kind).toBe('array');
    if (out.kind === 'array') {
      // Should fall back gracefully — null element optional is fine
      expect(out.element.optional).toBe(true);
    }
  });
});
