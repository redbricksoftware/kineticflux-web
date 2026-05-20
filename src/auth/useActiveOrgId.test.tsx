import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useActiveOrgId } from './useActiveOrgId';
import { useAuthStore } from './authStore';
import { IMPERSONATION_CURRENT_KEY } from '@/api/platform/useImpersonationCurrent';
import type { ImpersonationCurrentDTO } from '@kineticflux/shared-dto/dist/platform/impersonationSession.dto';

const PRIMARY_ORG = 'org-primary';
const URL_ORG = 'org-from-url';
const IMPERSONATION_TARGET_ORG = 'org-impersonated';

function setUserWithPrimaryOrg() {
  useAuthStore.setState({
    userPermissions: [
      { organizationId: null, permissions: [PermissionENUM.SUPER_ADMIN_SUPER_ADMIN] },
      { organizationId: PRIMARY_ORG, permissions: [PermissionENUM.FLOW_READ] },
    ],
    isAuthenticated: true,
  });
}

function setUserWithNoOrgMembership() {
  useAuthStore.setState({
    userPermissions: [
      { organizationId: null, permissions: [PermissionENUM.SUPER_ADMIN_SUPER_ADMIN] },
    ],
    isAuthenticated: true,
  });
}

let qc: QueryClient;

function seedImpersonation(targetOrgId: string) {
  const value: ImpersonationCurrentDTO = {
    session: {
      id: 's1',
      adminUserId: 'admin',
      targetUserId: 'target',
      targetOrgId,
      reason: 'smoke',
      startedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      lastActivityAt: new Date().toISOString(),
      endedAt: null,
      endReason: null,
    },
    targetUser: { emailOrUserName: 't@x', name: 'Target' },
    targetOrg: { name: 'Target Org', externalOrgId: null },
  };
  qc.setQueryData(IMPERSONATION_CURRENT_KEY, value);
}

function wrapAt(path: string, routePattern: string = '*') {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePattern} element={children} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('useActiveOrgId', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it('returns the :orgId param when the route declares one', () => {
    setUserWithPrimaryOrg();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt(`/admin/organizations/${URL_ORG}`, '/admin/organizations/:orgId'),
    });
    expect(result.current).toBe(URL_ORG);
  });

  it('falls back to primary membership on org-scoped routes without :orgId (/flows)', () => {
    setUserWithPrimaryOrg();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/flows'),
    });
    expect(result.current).toBe(PRIMARY_ORG);
  });

  it('falls back to primary membership on /flows/:id', () => {
    setUserWithPrimaryOrg();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/flows/abc'),
    });
    expect(result.current).toBe(PRIMARY_ORG);
  });

  it.each(['/logs', '/schedules', '/secrets'])(
    'falls back to primary membership on %s',
    (path) => {
      setUserWithPrimaryOrg();
      const { result } = renderHook(() => useActiveOrgId(), {
        wrapper: wrapAt(path),
      });
      expect(result.current).toBe(PRIMARY_ORG);
    },
  );

  it('returns null on platform-level admin routes (no org context)', () => {
    setUserWithPrimaryOrg();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/admin/users'),
    });
    expect(result.current).toBeNull();
  });

  it('returns null on the /admin/organizations list page', () => {
    setUserWithPrimaryOrg();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/admin/organizations'),
    });
    expect(result.current).toBeNull();
  });

  it('returns null on /settings/profile', () => {
    setUserWithPrimaryOrg();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/settings/profile'),
    });
    expect(result.current).toBeNull();
  });

  it('returns null on /flows when the user has no org-scoped membership', () => {
    setUserWithNoOrgMembership();
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/flows'),
    });
    expect(result.current).toBeNull();
  });

  // Bug #32 — impersonation should redirect org-scoped routing to the target org.
  it('prefers the impersonation target org over the admin primary org on org-scoped routes', () => {
    setUserWithPrimaryOrg();
    seedImpersonation(IMPERSONATION_TARGET_ORG);
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/home'),
    });
    expect(result.current).toBe(IMPERSONATION_TARGET_ORG);
  });

  it('lets URL :orgId still win when impersonation is active (deep links unchanged)', () => {
    setUserWithPrimaryOrg();
    seedImpersonation(IMPERSONATION_TARGET_ORG);
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt(`/admin/organizations/${URL_ORG}`, '/admin/organizations/:orgId'),
    });
    expect(result.current).toBe(URL_ORG);
  });

  // Regression: the impersonation /current endpoint can return a 200 with a
  // body that's not null but also doesn't carry `.session` (e.g. legacy clients,
  // intermediate envelopes). Accessing `.targetOrgId` through a single `?.`
  // crashes when `data.session` is undefined. Both optional chains required.
  it('does not crash when impersonation /current returns a body with no session field', () => {
    setUserWithPrimaryOrg();
    // Seed the query cache with a malformed response — object present, session absent.
    qc.setQueryData(IMPERSONATION_CURRENT_KEY, {} as unknown as ImpersonationCurrentDTO);
    const { result } = renderHook(() => useActiveOrgId(), {
      wrapper: wrapAt('/home'),
    });
    expect(result.current).toBe(PRIMARY_ORG);
  });
});
