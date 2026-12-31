import { describe, expect, it } from 'vitest';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO, SchemaTreeObjectDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { inferSchemaFromSample } from './schema/inferSchemaFromSample';
import { ofType, TARGET_TYPES, typeNameOf, withFieldFor } from './targetField';

const source = inferSchemaFromSample({
  name: 'a', note: null, isPaid: true,
  totals: { subtotal: 880, note: null },
  seller: { name: 'b' },
  tags: ['x'], items: [{ unit: 'hour' }], nothing: [], grid: [[1]],
});
const dynamic = { id: 'd', name: 'greeting', scope: '$', outputType: 'number', kind: 'js' } as DynamicFieldDTO;
const empty: SchemaTreeObjectDTO = { kind: 'object', optional: false, fields: {} };
const add = (path: string, target = empty) => withFieldFor(path, source, [dynamic], target);

describe('a target field for a source field', () => {
  it.each([
    ['$.name', 'name', 'string'],
    ['$.isPaid', 'isPaid', 'boolean'],
    ['$.totals.subtotal', 'subtotal', 'number'],
    ['$.totals', 'totals', 'object'],
    ['$.tags', 'tags', 'string[]'],
    ['$.items', 'items', 'object[]'],
    ['$.grid', 'grid', 'number[][]'],
    ['$.$dynamic.greeting', 'greeting', 'number'],
    // Empty in the sample: the usual type.
    ['$.note', 'note', 'string'],
    ['$.nothing', 'nothing', 'object[]'],
  ])('%s becomes %s of the type %s', (path, name, type) => {
    const added = add(path)!;
    expect(added.name).toBe(name);
    expect(typeNameOf(added.target.fields[name]!)).toBe(type);
    expect(added.target.fields[name]!.optional).toBe(true);
  });

  it('asks nothing about the inside of an object: another record may have other fields', () => {
    const any: SchemaTreeDTO = { kind: 'object', fields: {}, optional: true };
    expect(add('$.totals')!.target.fields.totals).toEqual(any);
    expect(add('$.items')!.target.fields.items).toMatchObject({ element: any });
  });

  it('gets a name that is free, and leaves the other fields', () => {
    const first = add('$.name')!.target;
    const second = add('$.seller.name', first)!;
    expect(second.name).toBe('seller_name');
    expect(add('$.seller.name', second.target)!.name).toBe('seller_name_2');
    expect(Object.keys(add('$.name', first)!.target.fields)).toEqual(['name', 'name_2']);
  });

  it('is not made for a path that is not there', () => {
    expect(add('$.gone')).toBeNull();
  });

  it.each(TARGET_TYPES)('can be of the type %s', (type) => {
    expect(typeNameOf(ofType(type, false))).toBe(type);
    expect(ofType(type, false).optional).toBe(false);
  });
});
