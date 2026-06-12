import { describe, it, expect } from 'vitest';
import { parseOpenApi } from './parseOpenApi';
import type { SchemaTreeObjectDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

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
    const schema = out.schemas.get('/orders/{id}|GET|200') as SchemaTreeObjectDTO;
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
    const schema = out.schemas.get('/x|GET|200') as SchemaTreeObjectDTO;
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
    expect(out.schemas.get('/x|GET|200')?.kind).toBe('array');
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
    const schema = out.schemas.get('/x|GET|200');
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
