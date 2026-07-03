import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useProfile } from './useProfile';
import { useAuthStore } from '@/auth/authStore';
import { signMockAccessToken } from '@/mocks/fixtures/jwt';
import { mockUsers } from '@/mocks/fixtures/users';
import { findMembershipsByUserId } from '@/mocks/fixtures/memberships';

// WEB-TEST-004: renders the REAL useProfile hook against the real /auth/profile
// MSW handler (not a mocked useProfile, like ProfilePage.test.tsx uses) so a
// future handler/DTO drift is actually caught. ProfileResponse requires
// `user.{userId,emailOrUserName,name,preferredLanguage,preferredTheme,
// isAccountActive}` and `memberships: ProfileMembership[]` — the handler used
// to return a flat top-level object with a UserPermissionEntry[] memberships
// shape, which would make `profile.user` undefined and throw in ProfilePage.

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

const [testUser] = mockUsers;
if (!testUser) throw new Error('mockUsers fixture is empty');

describe('useProfile (against the real /auth/profile MSW handler)', () => {
  beforeEach(async () => {
    const accessToken = await signMockAccessToken(testUser.userId, testUser.emailOrUserName);
    useAuthStore.setState({ isAuthenticated: true, accessToken });
  });

  it('resolves user fields nested under `user`, matching ProfileResponse', async () => {
    const { result } = renderHook(() => useProfile(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.user).toBeDefined();
    expect(result.current.data?.user.userId).toBe(testUser.userId);
    expect(result.current.data?.user.emailOrUserName).toBe(testUser.emailOrUserName);
    expect(result.current.data?.user.name).toBe(testUser.name);
    expect(result.current.data?.user.isAccountActive).toBe(testUser.isAccountActive);
  });

  it('resolves memberships in the ProfileMembership shape, not UserPermissionEntry', async () => {
    const { result } = renderHook(() => useProfile(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const expected = findMembershipsByUserId(testUser.userId).map((m) => ({
      roleMembershipId: m.roleMembershipId,
      roleId: `role-${m.roleENUM}`,
      organizationId: m.organizationId,
      isActive: m.isActive,
    }));
    expect(result.current.data?.memberships).toEqual(expected);
    // A ProfileMembership row must NOT carry a `permissions` array (that's the
    // shape of the OLD, wrong UserPermissionEntry response).
    for (const row of result.current.data?.memberships ?? []) {
      expect(row).not.toHaveProperty('permissions');
    }
  });
});
