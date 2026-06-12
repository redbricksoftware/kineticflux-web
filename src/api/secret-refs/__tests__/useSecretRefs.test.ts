import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { SecretKindENUM } from '@kineticflux/shared-dto/enums/secretKind.enum';
import { useCreateSecretRef, useDeleteSecretRef, secretRefsKey } from '../useSecretRefs';

vi.mock('@/api/secret-refs', () => ({
  listSecretRefs: vi.fn(),
  createSecretRef: vi.fn(),
  deleteSecretRef: vi.fn(),
}));

import { createSecretRef, deleteSecretRef } from '@/api/secret-refs';

const ORG_ID = 'org-test';

const mockSecretRef = {
  secretRefId: 'ref-1',
  name: 'My API Key',
  kind: SecretKindENUM.API_KEY,
  vaultPath: 'vault/path',
  isActive: true,
  createdAt: null,
};

const mockSecretRefOauth = {
  secretRefId: 'ref-2',
  name: 'My OAuth Token',
  kind: SecretKindENUM.OAUTH_TOKEN,
  vaultPath: 'vault/path2',
  isActive: true,
  createdAt: null,
};

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children);
  }
  return { wrapper, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useCreateSecretRef — cache invalidation', () => {
  it('invalidates the prefix [secretRefs, orgId] so both "all" and kind-specific caches refresh', async () => {
    vi.mocked(createSecretRef).mockResolvedValueOnce(mockSecretRef);

    const { wrapper, qc } = makeWrapper();

    // Pre-populate both the 'all' and kind-specific cache entries
    qc.setQueryData(secretRefsKey(ORG_ID), [mockSecretRefOauth]);
    qc.setQueryData(secretRefsKey(ORG_ID, SecretKindENUM.API_KEY), []);

    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(
      () => useCreateSecretRef(ORG_ID, SecretKindENUM.API_KEY),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate({
        name: 'My API Key',
        kind: SecretKindENUM.API_KEY,
        value: 'secret-value',
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Must invalidate the prefix — NOT just the kind-specific key
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['secretRefs', ORG_ID] }),
    );

    // Verify the first call was the prefix invalidation
    const firstCallArg = invalidateSpy.mock.calls[0]?.[0];
    expect(firstCallArg).toEqual({ queryKey: ['secretRefs', ORG_ID] });
  });

  it('invalidating the prefix causes the kind-specific cache to be marked stale', async () => {
    vi.mocked(createSecretRef).mockResolvedValueOnce(mockSecretRef);

    const { wrapper, qc } = makeWrapper();

    // Seed both cache entries as non-stale
    qc.setQueryData(secretRefsKey(ORG_ID), [mockSecretRefOauth]);
    qc.setQueryData(secretRefsKey(ORG_ID, SecretKindENUM.API_KEY), []);

    const { result } = renderHook(
      () => useCreateSecretRef(ORG_ID, SecretKindENUM.API_KEY),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate({
        name: 'My API Key',
        kind: SecretKindENUM.API_KEY,
        value: 'secret-value',
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // After invalidation both entries should be stale
    const allEntry = qc.getQueryState(secretRefsKey(ORG_ID));
    const kindEntry = qc.getQueryState(secretRefsKey(ORG_ID, SecretKindENUM.API_KEY));

    expect(allEntry?.isInvalidated).toBe(true);
    expect(kindEntry?.isInvalidated).toBe(true);
  });
});

describe('useDeleteSecretRef — cache invalidation', () => {
  it('invalidates the prefix [secretRefs, orgId] so both "all" and kind-specific caches refresh', async () => {
    vi.mocked(deleteSecretRef).mockResolvedValueOnce(undefined);

    const { wrapper, qc } = makeWrapper();

    // Pre-populate both cache entries
    qc.setQueryData(secretRefsKey(ORG_ID), [mockSecretRef, mockSecretRefOauth]);
    qc.setQueryData(secretRefsKey(ORG_ID, SecretKindENUM.API_KEY), [mockSecretRef]);

    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useDeleteSecretRef(ORG_ID), { wrapper });

    await act(async () => {
      result.current.mutate({ secretRefId: 'ref-1' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Must invalidate the prefix
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['secretRefs', ORG_ID] }),
    );
  });

  it('marks both "all" and kind-specific cache entries stale after delete', async () => {
    vi.mocked(deleteSecretRef).mockResolvedValueOnce(undefined);

    const { wrapper, qc } = makeWrapper();

    qc.setQueryData(secretRefsKey(ORG_ID), [mockSecretRef, mockSecretRefOauth]);
    qc.setQueryData(secretRefsKey(ORG_ID, SecretKindENUM.API_KEY), [mockSecretRef]);

    const { result } = renderHook(() => useDeleteSecretRef(ORG_ID), { wrapper });

    await act(async () => {
      result.current.mutate({ secretRefId: 'ref-1' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const allEntry = qc.getQueryState(secretRefsKey(ORG_ID));
    const kindEntry = qc.getQueryState(secretRefsKey(ORG_ID, SecretKindENUM.API_KEY));

    expect(allEntry?.isInvalidated).toBe(true);
    expect(kindEntry?.isInvalidated).toBe(true);
  });
});
