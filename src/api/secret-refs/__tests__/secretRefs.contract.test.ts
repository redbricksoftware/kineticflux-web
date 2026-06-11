/**
 * Contract tests for src/api/secret-refs/index.ts (web-07-F1).
 *
 * These tests exercise the REAL listSecretRefs / createSecretRef / deleteSecretRef
 * functions (not mocked) to verify:
 * - correct HTTP method, URL, and query params for each call
 * - createSecretRef sends the secret `value` in the POST body (never a query param)
 * - deleteSecretRef sends `force` as a query param (not in the body)
 * - org-scoping is present in every URL
 *
 * The axios `client` is mocked at the module level so no real HTTP is needed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SecretKindENUM } from '@kineticflux/shared-dto/enums/secretKind.enum';

// vi.mock factory must use inline vi.fn() — no top-level variables allowed because
// the factory is hoisted to the top of the file before variable declarations run.
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

import { listSecretRefs, createSecretRef, deleteSecretRef } from '../index';
import { client } from '@/api/client';

const getMock = vi.mocked(client.get);
const postMock = vi.mocked(client.post);
const deleteMock = vi.mocked(client.delete);

const ORG_ID = 'org-abc';

const mockSecret = {
  secretRefId: 'ref-1',
  name: 'MY_KEY',
  kind: SecretKindENUM.API_KEY,
  vaultPath: 'v/p',
  isActive: true,
  createdAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('listSecretRefs (web-07-F1)', () => {
  it('GETs /organizations/:orgId/secret-refs without a kind param', async () => {
    getMock.mockResolvedValueOnce({ data: [mockSecret] });

    const result = await listSecretRefs(ORG_ID);

    expect(getMock).toHaveBeenCalledWith(
      `/organizations/${ORG_ID}/secret-refs`,
      expect.objectContaining({ params: undefined }),
    );
    expect(result).toEqual([mockSecret]);
  });

  it('GETs /organizations/:orgId/secret-refs with a kind query param when specified', async () => {
    getMock.mockResolvedValueOnce({ data: [mockSecret] });

    await listSecretRefs(ORG_ID, SecretKindENUM.API_KEY);

    expect(getMock).toHaveBeenCalledWith(
      `/organizations/${ORG_ID}/secret-refs`,
      expect.objectContaining({ params: { kind: SecretKindENUM.API_KEY } }),
    );
  });
});

describe('createSecretRef (web-07-F1)', () => {
  it('POSTs to /organizations/:orgId/secret-refs with the secret value in the request body', async () => {
    postMock.mockResolvedValueOnce({ data: mockSecret });

    const result = await createSecretRef(ORG_ID, {
      name: 'MY_KEY',
      kind: SecretKindENUM.API_KEY,
      value: 'super-secret-value',
    });

    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${ORG_ID}/secret-refs`,
      { name: 'MY_KEY', kind: SecretKindENUM.API_KEY, value: 'super-secret-value' },
    );
    expect(result).toEqual(mockSecret);
  });

  it('sends the secret value in the body, never in a query param (no params key in config)', async () => {
    postMock.mockResolvedValueOnce({ data: mockSecret });

    await createSecretRef(ORG_ID, {
      name: 'MY_KEY',
      kind: SecretKindENUM.API_KEY,
      value: 'super-secret-value',
    });

    // The third argument to client.post is axios config; it must be absent or empty —
    // the secret must NOT appear as a query param where it could end up in access logs.
    const callArgs = postMock.mock.calls[0];
    const config = callArgs?.[2]; // third arg = AxiosRequestConfig
    expect(config?.params).toBeUndefined();
    expect(callArgs?.[1]).toMatchObject({ value: 'super-secret-value' });
  });
});

describe('deleteSecretRef (web-07-F1)', () => {
  it('DELETEs /organizations/:orgId/secret-refs/:secretRefId', async () => {
    deleteMock.mockResolvedValueOnce({ data: undefined });

    await deleteSecretRef(ORG_ID, 'ref-1');

    expect(deleteMock).toHaveBeenCalledWith(
      `/organizations/${ORG_ID}/secret-refs/ref-1`,
      expect.objectContaining({ params: undefined }),
    );
  });

  it('sends force=true as a query param when the option is set', async () => {
    deleteMock.mockResolvedValueOnce({ data: undefined });

    await deleteSecretRef(ORG_ID, 'ref-1', { force: true });

    expect(deleteMock).toHaveBeenCalledWith(
      `/organizations/${ORG_ID}/secret-refs/ref-1`,
      expect.objectContaining({ params: { force: 'true' } }),
    );
  });

  it('does not send a force param when the option is absent', async () => {
    deleteMock.mockResolvedValueOnce({ data: undefined });

    await deleteSecretRef(ORG_ID, 'ref-1');

    const callArg = deleteMock.mock.calls[0]?.[1] as { params?: unknown } | undefined;
    expect(callArg?.params).toBeUndefined();
  });
});
