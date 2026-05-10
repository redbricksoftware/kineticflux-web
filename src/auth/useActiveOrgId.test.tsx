import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useActiveOrgId } from './useActiveOrgId';
import { useAuthStore } from './authStore';

const PRIMARY_ORG = 'org-primary';
const URL_ORG = 'org-from-url';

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

function wrapAt(path: string, routePattern: string = '*') {
  return ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={routePattern} element={children} />
      </Routes>
    </MemoryRouter>
  );
}

describe('useActiveOrgId', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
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
});
