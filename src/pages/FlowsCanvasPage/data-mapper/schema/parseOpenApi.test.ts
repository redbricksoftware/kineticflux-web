/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect } from 'vitest';
import { parseOpenApi } from './parseOpenApi';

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
    const schema = out.schemas.get('/orders/{id}|GET|200');
    expect(schema?.kind).toBe('object');
    expect((schema as any).fields.id.optional).toBe(false);
    expect((schema as any).fields.customer.kind).toBe('object');
    expect((schema as any).fields.customer.fields.name.scalarType).toBe('string');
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
