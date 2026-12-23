import { describe, it, expect } from 'vitest';
import { parseOpenApi } from './parseOpenApi';
import type { SchemaTreeDTO, SchemaTreeObjectDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

const minimalSpec = {
  openapi: '3.0.0',
  paths: {
    '/orders/{id}': {
      get: {
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id'],
                  properties: {
                    id: { type: 'string' },
                    customer: { $ref: '#/components/schemas/Customer' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Customer: { type: 'object', properties: { name: { type: 'string' } } },
    },
  },
};

describe('parseOpenApi', () => {
  it('parses a minimal spec into endpoints + schemas', () => {
    const out = parseOpenApi(JSON.stringify(minimalSpec));
    expect(out.endpoints).toEqual([{ path: '/orders/{id}', method: 'GET', statuses: ['200'] }]);
    const schema = out.schemaOf('/orders/{id}', 'GET', '200')?.tree as SchemaTreeObjectDTO;
    expect(schema?.kind).toBe('object');
    expect(schema.fields['id']?.optional).toBe(false);
    const customer = schema.fields['customer'] as SchemaTreeObjectDTO;
    expect(customer.kind).toBe('object');
    // name is a scalar inside the resolved Customer object
    expect(customer.fields['name']).toBeDefined();
  });

  // R3 finding #3: two sibling fields that both reference the same $ref must
  // both resolve — the old shared `seen` set would collapse the second one
  // into an empty object {} (false cycle hit).
  it('resolves sibling $refs to the same definition independently', () => {
    const spec = {
      openapi: '3.0.0',
      paths: {
        '/x': {
          get: {
            responses: {
              '200': {
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: {
                        billing: { $ref: '#/components/schemas/Address' },
                        shipping: { $ref: '#/components/schemas/Address' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Address: {
            type: 'object',
            properties: {
              street: { type: 'string' },
              city: { type: 'string' },
            },
          },
        },
      },
    };
    const out = parseOpenApi(JSON.stringify(spec));
    const schema = out.schemaOf('/x', 'GET', '200')?.tree as SchemaTreeObjectDTO;
    // Both sibling fields should resolve to full Address objects, not empty {}
    const billing = schema.fields['billing'] as SchemaTreeObjectDTO;
    const shipping = schema.fields['shipping'] as SchemaTreeObjectDTO;
    expect(billing.kind).toBe('object');
    expect(billing.fields['street']).toBeDefined();
    expect(shipping.kind).toBe('object');
    expect(shipping.fields['city']).toBeDefined();
  });

  it('handles arrays', () => {
    const out = parseOpenApi(JSON.stringify({
      openapi: '3.0.0',
      paths: { '/x': { get: { responses: { '200': { content: { 'application/json': { schema: {
        type: 'array',
        items: { type: 'object', properties: { sku: { type: 'string' } } },
      }}}}}}}},
    }));
    expect(out.schemaOf('/x', 'GET', '200')?.tree?.kind).toBe('array');
  });

  // Security: a crafted spec whose properties block contains "__proto__" (or
  // "constructor"/"prototype") must not pollute Object.prototype and the key
  // must be silently dropped from the inferred schema.  Mirrors the guard in
  // inferSchemaFromSample.ts (web-22-F1).
  it('drops __proto__/constructor/prototype property names and does not pollute Object.prototype', () => {
    const proto = Object.prototype as Record<string, unknown>;
    const before = Object.keys(proto).length;

    const spec = {
      openapi: '3.0.0',
      paths: {
        '/x': {
          get: {
            responses: {
              '200': {
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: {
                        // Dangerous keys that must be filtered out
                        __proto__: { type: 'object', properties: { injected: { type: 'string' } } },
                        constructor: { type: 'string' },
                        prototype: { type: 'string' },
                        // A normal field that must survive
                        name: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    };

    const out = parseOpenApi(JSON.stringify(spec));
    const schema = out.schemaOf('/x', 'GET', '200')?.tree;
    expect(schema?.kind).toBe('object');
    if (schema?.kind === 'object') {
      // Dangerous keys must not appear in the inferred fields
      expect(Object.prototype.hasOwnProperty.call(schema.fields, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(schema.fields, 'constructor')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(schema.fields, 'prototype')).toBe(false);
      // Normal field must still be present
      expect(schema.fields['name']).toBeDefined();
      // The fields object itself must use a null prototype (no inherited keys)
      expect(Object.getPrototypeOf(schema.fields)).toBeNull();
    }

    // Object.prototype must not have been polluted
    expect(Object.keys(proto).length).toBe(before);
    expect((proto as Record<string, unknown>)['injected']).toBeUndefined();
  });
});

describe('parseOpenApi: what generated documents hold', () => {
  const of = (schema: object, components: object = {}) =>
    parseOpenApi(JSON.stringify({ openapi: '3.1.0', paths: { '/x': { get: { responses: { '200': { content: { 'application/json': { schema } } } } } } }, components })).schemaOf('/x', 'GET', '200')!;
  const plain = (tree: unknown) => JSON.parse(JSON.stringify(tree)) as unknown;
  const scalar = (scalarType: string, optional = true) => ({ kind: 'scalar', scalarType, optional });
  const Customer = { type: 'object', required: ['id'], properties: { id: { type: 'integer' }, name: { type: 'string' } } };

  it('takes over compositions, type lists, enums without a type and values of any kind (web-040-06)', () => {
    const { tree, unresolved, cut } = of(
      {
        allOf: [
          { type: 'object', properties: { owner: { allOf: [{ $ref: '#/components/schemas/Customer' }], nullable: true } } },
          { required: ['note'], properties: { note: { type: ['string', 'null'] }, level: { enum: [null, 'low', 'high'] }, fixed: { const: 3 }, any: {} } },
        ],
      },
      { schemas: { Customer } },
    );
    expect(plain(tree)).toEqual({
      kind: 'object', optional: false,
      fields: {
        owner: { kind: 'object', optional: true, fields: { id: scalar('number', false), name: scalar('string') } },
        note: scalar('string', false), level: scalar('string'), fixed: scalar('number'), any: { kind: 'object', optional: true, fields: {} },
      },
    });
    expect([unresolved, cut]).toEqual([[], false]);
  });

  it('has every field of the variants; one that not all of them need may be missing', () => {
    const { tree } = of({ oneOf: [{ type: 'null' }, { type: 'string' }, Customer, { required: ['id', 'tax'], properties: { id: { type: 'integer' }, tax: { type: 'string' } } }] });
    expect(plain(tree)).toMatchObject({ kind: 'object', fields: { id: scalar('number'), name: scalar('string'), tax: scalar('string') } });
    expect(plain(of({ anyOf: [Customer, { type: 'null' }] }).tree)).toMatchObject({ fields: { id: scalar('number', false), name: scalar('string') } });
  });

  it('follows references of responses and path items, also to other places, and names those that lead nowhere', () => {
    const doc = parseOpenApi(JSON.stringify({
      paths: { '/x': { $ref: '#/components/pathItems/X' } },
      components: {
        pathItems: { X: { get: { responses: { '200': { $ref: '#/components/responses/Ok' } } } } },
        responses: { Ok: { content: { 'application/json': { schema: { properties: { a: { $ref: '#/definitions/a~1b' }, b: { $ref: 'other.yaml#/B' } } } } } } },
      },
      definitions: { 'a/b': { type: 'boolean' } },
    }));
    expect(doc.endpoints).toEqual([{ path: '/x', method: 'GET', statuses: ['200'] }]);
    const { tree, unresolved } = doc.schemaOf('/x', 'GET', '200')!;
    expect(plain(tree)).toMatchObject({ fields: { a: scalar('boolean'), b: { kind: 'object', fields: {} } } });
    expect(unresolved).toEqual(['other.yaml#/B']);
  });

  it('cuts schemas that refer to each other where they get too large, and keeps every field of the first levels (web-040-07)', () => {
    const names = Array.from({ length: 14 }, (_, i) => `S${i}`);
    const schemas = Object.fromEntries(names.map((n) => [n, { type: 'object', properties: { id: { type: 'string' }, ...Object.fromEntries(names.map((m) => [m, { $ref: `#/components/schemas/${m}` }])) } }]));
    const { tree, cut } = of({ $ref: '#/components/schemas/S0' }, { schemas });
    expect(cut).toBe(true);
    const size = (t: SchemaTreeDTO): number => 1 + (t.kind === 'object' ? Object.values(t.fields).reduce((n, f) => n + size(f), 0) : 0);
    expect(size(tree)).toBeLessThanOrEqual(5_000);
    expect(Object.keys((tree as SchemaTreeObjectDTO).fields)).toEqual(['id', ...names]);
    expect((tree as SchemaTreeObjectDTO).fields.S13).toMatchObject({ kind: 'object', fields: { id: scalar('string') } });
  });

  it('comes to an end with a YAML document that contains itself', () => {
    const doc = parseOpenApi('paths:\n  /x:\n    get:\n      responses:\n        "200":\n          content:\n            application/json:\n              schema: &a\n                allOf: [*a]\n                properties: { self: *a, id: { type: string } }\n');
    expect(doc.schemaOf('/x', 'GET', '200')).toMatchObject({ cut: true, tree: { kind: 'object' } });
  });
});
