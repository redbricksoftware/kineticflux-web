import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { useVaultStatus, useInitializeVault, useVerifyToken, useLockVault, useRotateVault, useMigrateVault, useLockedOrgsForBanner } from './orgVault';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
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
    await result.current.init.mutateAsync({});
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
