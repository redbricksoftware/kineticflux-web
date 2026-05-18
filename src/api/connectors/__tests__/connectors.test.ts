import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fetchCredentialSchema,
  testCredentials,
  updateConnectorInstanceForVendor,
} from '@/api/connectors';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

describe('connectors API client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('fetchCredentialSchema', () => {
    it('GETs /connectors/:vendor/credential-schema and returns parsed body', async () => {
      const schema = {
        vendor: 'adp',
        testable: true,
        fields: [
          { key: 'clientId', displayName: 'Client ID', type: 'text' as const, required: true },
        ],
      };
      (client.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: schema });

      const result = await fetchCredentialSchema('adp');

      expect(client.get).toHaveBeenCalledWith('/connectors/adp/credential-schema');
      expect(result).toEqual(schema);
    });
  });

  describe('testCredentials', () => {
    it('POSTs /organizations/:orgId/connectors/:vendor/credential-test with fields wrapped', async () => {
      const response = { status: 'ok', durationMs: 123 };
      (client.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: response });

      const result = await testCredentials('org1', 'adp', { clientId: 'x' });

      expect(client.post).toHaveBeenCalledWith(
        '/organizations/org1/connectors/adp/credential-test',
        { fields: { clientId: 'x' } },
      );
      expect(result).toEqual(response);
    });
  });

  describe('updateConnectorInstanceForVendor', () => {
    it('PATCHes /organizations/:orgId/connectors/:vendor/instances/:instanceId with body', async () => {
      const updated = { id: 'inst1', name: 'NEW' };
      (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: updated });

      const result = await updateConnectorInstanceForVendor('org1', 'adp', 'inst1', {
        name: 'NEW',
      });

      expect(client.patch).toHaveBeenCalledWith(
        '/organizations/org1/connectors/adp/instances/inst1',
        { name: 'NEW' },
      );
      expect(result).toEqual(updated);
    });
  });
});
