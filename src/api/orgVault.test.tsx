import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import {
  useVaultStatus,
  newRetryKey,
  useInitializeVault,
  useVerifyToken,
  useLockVault,
  useRotateVault,
  useMigrateVault,
  useLockedOrgsForBanner,
  useRotateVaultPreview,
  useRotateVaultCommit,
  useRecoverVault,
  useResumeRotation,
  useAddRecoveryShares,
  useAdminLockVault,
} from './orgVault';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe('useVaultStatus', () => {
  beforeEach(() => resetMockVaults());

  it('returns the active vault status for the given org', async () => {
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 2,
      cacheState: 'cached',
    });
    const { result } = renderHook(() => useVaultStatus('org-A'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.status).toBe(OrgVaultStatusENUM.ACTIVE));
    expect(result.current.data?.kekVersion).toBe(2);
  });

  it('skips fetching when orgId is empty', () => {
    const { result } = renderHook(() => useVaultStatus(''), { wrapper: wrapper() });
    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('vault mutations', () => {
  beforeEach(() => resetMockVaults());

  it('useInitializeVault posts and invalidates status', async () => {
    const { result } = renderHook(() => ({
      init: useInitializeVault('org-A'),
      status: useVaultStatus('org-A'),
    }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.status.data).toBeDefined());
    await result.current.init.mutateAsync({ body: {}, retryKey: newRetryKey() });
    await waitFor(() => expect(result.current.status.data?.status).toBe(OrgVaultStatusENUM.ACTIVE));
  });

  it('useVerifyToken returns { valid }', async () => {
    const { result } = renderHook(() => useVerifyToken('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({ orgToken: 'a'.repeat(40) });
    expect(r.valid).toBe(true);
  });

  it('useLockVault returns { status: LOCKED }', async () => {
    const { result } = renderHook(() => useLockVault('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync();
    expect(r.status).toBe('LOCKED');
  });
});

describe('long-running mutations', () => {
  beforeEach(() => resetMockVaults());

  it('useRotateVault posts and bumps kekVersion', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    const { result } = renderHook(() => useRotateVault('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({ currentToken: 'a'.repeat(40) });
    expect(r.kekVersion).toBe(2);
  });

  it('useMigrateVault returns { operationId } (async 202 accepted)', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', migrationPending: true, migrationPendingCount: 4 });
    const { result } = renderHook(() => useMigrateVault('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync();
    expect(r.operationId).toBeDefined();
  });
});

// web-05-F4: Two-phase rotate/recover/resume/add-shares hooks were untested.
// These tests assert the request path, body shape, and returned envelope to
// pin the wire contract for security-sensitive vault operations.
// IMPORTANT: share material comes ONLY from the HTTP body, NEVER from SSE
// (svc VaultEventBusService.stripShareData — web-35-F2).

describe('two-phase rotate (preview + commit)', () => {
  beforeEach(() => resetMockVaults());

  it('useRotateVaultPreview posts to /vault/rotate/preview and returns newToken + newShares from the HTTP body', async () => {
    const { result } = renderHook(() => useRotateVaultPreview('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({ currentToken: 'a'.repeat(40) });
    // The response body (not SSE) carries the new token and shares.
    expect(r.newToken).toBeDefined();
    expect(r.newToken.length).toBeGreaterThan(0);
    expect(Array.isArray(r.newShares)).toBe(true);
    expect(r.newShares.length).toBeGreaterThan(0);
    expect(typeof r.threshold).toBe('number');
    expect(typeof r.totalShares).toBe('number');
    // holderHints array has same length as shares
    expect(r.holderHints.length).toBe(r.totalShares);
  });

  it('useRotateVaultCommit posts to /vault/rotate/commit and returns operationId (202 Accepted)', async () => {
    const { result } = renderHook(() => useRotateVaultCommit('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({
      currentToken: 'a'.repeat(40),
      newToken: 'b'.repeat(44),
    });
    expect(r.operationId).toBeDefined();
  });

  it('useRotateVaultPreview 422 re-throws (caller handles canary mismatch)', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () =>
        HttpResponse.json({ message: 'TOKEN_INVALID' }, { status: 422 }),
      ),
    );
    const { result } = renderHook(() => useRotateVaultPreview('org-A'), { wrapper: wrapper() });
    await expect(result.current.mutateAsync({ currentToken: 'bad' })).rejects.toBeDefined();
  });
});

describe('useRecoverVault', () => {
  beforeEach(() => resetMockVaults());

  it('posts to /vault/recover and returns new generatedToken and newShares from HTTP body', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    const { result } = renderHook(() => useRecoverVault('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({ shares: ['s1', 's2', 's3'] });
    expect(r.orgVaultId).toBeDefined();
    // MSW fixture returns a generatedToken for recovery
    expect(r.generatedToken).toBeDefined();
  });

  it('invalidates vault cache on success', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const w = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRecoverVault('org-A'), { wrapper: w });
    await result.current.mutateAsync({ shares: ['s1', 's2', 's3'] });
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['vault', 'org-A'] }),
    ));
  });
});

describe('useResumeRotation', () => {
  beforeEach(() => resetMockVaults());

  it('posts to /vault/resume-rotation and returns kekVersion', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, pendingKekVersion: 2, cacheState: 'cached' });
    const { result } = renderHook(() => useResumeRotation('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({ currentToken: 'a'.repeat(40), newToken: 'b'.repeat(44) });
    expect(typeof r.kekVersion).toBe('number');
  });
});

describe('useAddRecoveryShares', () => {
  beforeEach(() => resetMockVaults());

  it('posts to /vault/recovery-shares and returns shares array + threshold + totalShares from HTTP body', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    const { result } = renderHook(() => useAddRecoveryShares('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync({
      orgToken: 'a'.repeat(40),
      threshold: 3,
      totalShares: 5,
      holderHints: ['alice', 'bob', 'carol', 'dave', 'eve'],
    });
    expect(Array.isArray(r.shares)).toBe(true);
    expect(r.shares.length).toBeGreaterThan(0);
    expect(typeof r.threshold).toBe('number');
    expect(typeof r.totalShares).toBe('number');
    // Shares must not be empty strings (would indicate a bad fixture)
    expect(r.shares.every((s) => s.length > 0)).toBe(true);
  });
});

describe('useAdminLockVault', () => {
  beforeEach(() => resetMockVaults());

  it('posts to /admin/organizations/:orgId/vault/lock and returns LOCKED status', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    const { result } = renderHook(() => useAdminLockVault('org-A'), { wrapper: wrapper() });
    const r = await result.current.mutateAsync();
    expect(r.status).toBe('LOCKED');
  });
});

describe('useLockedOrgsForBanner', () => {
  beforeEach(() => {
    resetMockVaults();
    // Seed permissions: MANAGE_ORG_VAULT for org-A and org-B,
    // VIEW_ORG_VAULT_STATUS only for org-C (must be excluded), and
    // a platform-level entry (organizationId === null) (must be excluded).
    useAuthStore.setState({
      isAuthenticated: true,
      userPermissions: [
        { organizationId: 'org-A', permissions: [PermissionENUM.MANAGE_ORG_VAULT] },
        { organizationId: 'org-B', permissions: [PermissionENUM.MANAGE_ORG_VAULT] },
        { organizationId: 'org-C', permissions: [PermissionENUM.VIEW_ORG_VAULT_STATUS] },
        { organizationId: null,    permissions: [PermissionENUM.MANAGE_ORG_VAULT] },
      ],
    } as Partial<ReturnType<typeof useAuthStore.getState>> as never);
  });

  it('also returns one with status LOCKED (web-007-01)', async () => {
    setMockVault('org-B', { ...defaultVaultView(), status: OrgVaultStatusENUM.LOCKED, kekVersion: 1, cacheState: 'locked' });
    server.use(http.get('/organizations/:orgId', ({ params }) => HttpResponse.json({ organizationId: params.orgId, name: 'B' })));
    const { result } = renderHook(() => useLockedOrgsForBanner(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.orgs).toEqual([{ orgId: 'org-B', orgName: 'B' }]));
  });

  it('returns only orgs that are ACTIVE+locked AND have a member-scoped MANAGE perm', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    setMockVault('org-B', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' });
    setMockVault('org-C', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'locked' });
    // Stub the org-summary lookup
    server.use(http.get('/organizations/:orgId', ({ params }) =>
      HttpResponse.json({
        organizationId: params.orgId,
        name: `Name of ${params.orgId}`,
        slug: '',
        isActive: true,
        memberCount: 1,
        createdAt: '2026-01-01',
      }),
    ));
    const { result } = renderHook(() => useLockedOrgsForBanner(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.orgs.map(o => o.orgId).sort()).toEqual(['org-A']));
    expect(result.current.orgs[0]!.orgName).toBe('Name of org-A');
  });
});

it('the status is asked for again after initialize failed: the vault may exist all the same (web-911-07)', async () => {
  let asked = 0;
  server.use(
    http.get('/organizations/:orgId/vault/status', () => {
      asked += 1;
      return HttpResponse.json(defaultVaultView());
    }),
    http.post('/organizations/:orgId/vault/initialize', () => HttpResponse.error()),
  );
  const { result } = renderHook(() => ({ status: useVaultStatus('org-A'), init: useInitializeVault('org-A') }), { wrapper: wrapper() });
  await waitFor(() => expect(result.current.status.isSuccess).toBe(true));
  const before = asked;
  await expect(result.current.init.mutateAsync({ body: {}, retryKey: 'k' })).rejects.toThrow();
  await waitFor(() => expect(asked).toBe(before + 1));
});
