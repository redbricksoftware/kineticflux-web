import { describe, it, expect, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from './authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { server } from '@/mocks/server';
import { signMockAccessToken } from '@/mocks/fixtures/jwt';

describe('authStore', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
  });

  describe('login', () => {
    it('stores access token, decodes user permissions, sets isAuthenticated', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.accessToken).toBeTruthy();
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

  describe('refreshAccessToken', () => {
    it('populates user from the refresh response when in-memory user is null', async () => {
      // Simulates a hard page reload: zustand state is empty, but the kf_refresh
      // cookie still buys us a session. The server returns the user alongside
      // the new access token; we must take it from the response, not from the
      // (null) in-memory store. Regression for "name clears to ? after refresh".
      const accessToken = await signMockAccessToken('u-bryce', 'bryce@acme.com');
      server.use(
        http.post('/auth/refresh_token', () =>
          HttpResponse.json({
            accessToken,
            user: {
              userId: 'u-bryce',
              emailOrUserName: 'bryce@acme.com',
              name: 'Bryce Deneen',
              preferredLanguage: 'en',
              preferredTheme: 'light',
            },
          }),
        ),
      );

      expect(useAuthStore.getState().user).toBeNull();
      await useAuthStore.getState().refreshAccessToken();
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.user?.name).toBe('Bryce Deneen');
      expect(s.user?.emailOrUserName).toBe('bryce@acme.com');
    });
  });

  describe('logout', () => {
    it('clears access token and isAuthenticated', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      await useAuthStore.getState().logout();
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.accessToken).toBeNull();
    });
  });

  describe('dbUnavailable', () => {
    it('defaults to false', () => {
      expect(useAuthStore.getState().dbUnavailable).toBe(false);
    });

    it('setDbUnavailable(true) flips the flag, successful login clears it', async () => {
      useAuthStore.getState().setDbUnavailable(true);
      expect(useAuthStore.getState().dbUnavailable).toBe(true);
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      expect(useAuthStore.getState().dbUnavailable).toBe(false);
    });
  });
});
