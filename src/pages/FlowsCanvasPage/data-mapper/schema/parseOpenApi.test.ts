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
});
