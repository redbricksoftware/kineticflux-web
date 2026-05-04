import { describe, it, expect, beforeEach } from 'vitest';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from './authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';

describe('authStore', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
  });

  describe('login', () => {
    it('stores tokens, decodes user permissions, sets isAuthenticated', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.accessToken).toBeTruthy();
      expect(s.refreshToken).toBeTruthy();
      expect(s.user?.emailOrUserName).toBe('bryce@acme.com');
      expect(s.userPermissions.length).toBeGreaterThan(0);
    });

    it('rejects on invalid credentials', async () => {
      await expect(
        useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'wrong' }),
      ).rejects.toThrow();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe('hasPermission', () => {
    it('always returns true when user has SUPER_ADMIN_SUPER_ADMIN', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'super@redbrick.com', password: 'password' });
      expect(useAuthStore.getState().hasPermission(null, PermissionENUM.FLOW_EDIT)).toBe(true);
      expect(useAuthStore.getState().hasPermission('any-org', PermissionENUM.ORGANIZATION_DELETE)).toBe(true);
    });

    it('grants platform-level permissions for any orgId', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
      expect(useAuthStore.getState().hasPermission(null, PermissionENUM.PLATFORM_ADMIN)).toBe(true);
      expect(useAuthStore.getState().hasPermission('any-org', PermissionENUM.PLATFORM_ADMIN)).toBe(true);
    });

    it('grants org-scoped permissions only for the matching orgId', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      expect(useAuthStore.getState().hasPermission(ACME_ORG_ID, PermissionENUM.FLOW_EDIT)).toBe(true);
      expect(useAuthStore.getState().hasPermission('other-org', PermissionENUM.FLOW_EDIT)).toBe(false);
    });
  });

  describe('logout', () => {
    it('clears tokens and isAuthenticated', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      await useAuthStore.getState().logout();
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.accessToken).toBeNull();
      expect(localStorage.getItem('ib.accessToken')).toBeNull();
    });
  });
});
