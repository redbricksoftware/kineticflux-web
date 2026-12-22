import { describe, it, expect, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from './authStore';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { server } from '@/mocks/server';
import { signMockAccessToken } from '@/mocks/fixtures/jwt';
import { setCachedElevationReason, getCachedElevationReason } from '@/auth/impersonation/elevationCache';

describe('authStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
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

  describe('mustChangePassword', () => {
    it('threads mustChangePassword through login', async () => {
      const accessToken = await signMockAccessToken('u-bryce', 'bryce@acme.com');
      server.use(
        http.post('/auth/login', () =>
          HttpResponse.json({
            accessToken,
            user: {
              userId: 'u-bryce',
              emailOrUserName: 'bryce@acme.com',
              name: 'Bryce Deneen',
              preferredLanguage: 'en',
              preferredTheme: 'light',
              mustChangePassword: true,
            },
          }),
        ),
      );

      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      expect(useAuthStore.getState().user?.mustChangePassword).toBe(true);
    });

    it('applySession replaces the access token and user in one shot', async () => {
      const accessToken = await signMockAccessToken('u-bryce', 'bryce@acme.com');
      useAuthStore.getState().applySession(accessToken, {
        userId: 'u-bryce',
        emailOrUserName: 'bryce@acme.com',
        name: 'Bryce Deneen',
        preferredLanguage: 'en',
        preferredTheme: 'light',
        mustChangePassword: false,
      });
      const s = useAuthStore.getState();
      expect(s.accessToken).toBe(accessToken);
      expect(s.user?.mustChangePassword).toBe(false);
      expect(s.user?.name).toBe('Bryce Deneen');
      expect(s.isAuthenticated).toBe(true);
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

  describe('refreshAccessToken decode failure (P0.1)', () => {
    it('re-throws a malformed-token decode as a transient REFRESH_DECODE_FAILED error with NO response', async () => {
      // A 200 response whose accessToken can't be decoded must NOT escape as an
      // ambiguous rejection. We wrap it so the proactive-refresh classifier
      // (httpStatusOf → undefined) treats it as an outage, keeping the session,
      // instead of being mistaken for an auth-invalid 401/403.
      server.use(
        http.post('/auth/refresh_token', () =>
          HttpResponse.json({ accessToken: 'not-a-valid-jwt' }),
        ),
      );

      let caught: unknown;
      try {
        await useAuthStore.getState().refreshAccessToken();
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error & { code?: string }).code).toBe('REFRESH_DECODE_FAILED');
      // No axios `response` → the classifier treats it as transient, not auth-invalid.
      expect((caught as { response?: unknown }).response).toBeUndefined();
      // The in-flight flag is cleared so a later refresh can retry.
      expect(useAuthStore.getState().isRefreshing).toBe(false);
    });
  });

  describe('refreshAccessToken coalescing', () => {
    it('coalesces concurrent refreshAccessToken calls into ONE network request and resolves the new token', async () => {
      const accessToken = await signMockAccessToken('u-bryce', 'bryce@acme.com');
      let calls = 0;
      server.use(
        http.post('/auth/refresh_token', async () => {
          calls++;
          await new Promise((r) => setTimeout(r, 20));
          return HttpResponse.json({ accessToken });
        }),
      );

      const store = useAuthStore.getState();
      const [a, b, c] = await Promise.all([
        store.refreshAccessToken(),
        store.refreshAccessToken(),
        store.refreshAccessToken(),
      ]);

      expect(calls).toBe(1); // single in-flight request
      expect(a).toBe(accessToken);
      expect(a).toBe(b);
      expect(b).toBe(c);
      expect(useAuthStore.getState().accessToken).toBe(accessToken);
    });

    it('clears the in-flight promise after rejection so the next call retries', async () => {
      const accessToken = await signMockAccessToken('u-bryce', 'bryce@acme.com');
      server.use(
        http.post('/auth/refresh_token', () => HttpResponse.json({ message: 'boom' }, { status: 500 }), {
          once: true,
        }),
      );
      await expect(useAuthStore.getState().refreshAccessToken()).rejects.toThrow();

      server.use(http.post('/auth/refresh_token', () => HttpResponse.json({ accessToken })));
      await expect(useAuthStore.getState().refreshAccessToken()).resolves.toBe(accessToken);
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

    // WEB-TEST-004: the test above only asserted in-memory state, which a
    // regression that drops the server call would still satisfy — the
    // HttpOnly kf_refresh cookie would stay live server-side and the
    // "logged out" session would still be refreshable. Spy the handler to
    // prove the POST actually fired, not just that local state was cleared.
    it('calls the server /auth/logout endpoint', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });

      let logoutRequestFired = false;
      server.use(
        http.post('/auth/logout', () => {
          logoutRequestFired = true;
          return new HttpResponse(null, { status: 204 });
        }),
      );

      await useAuthStore.getState().logout();

      expect(logoutRequestFired).toBe(true);
    });

    it('clears local state even when the server /auth/logout call fails (best-effort)', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      server.use(
        http.post('/auth/logout', () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      );

      await expect(useAuthStore.getState().logout()).resolves.toBeUndefined();
      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.accessToken).toBeNull();
    });

    // WEB-SEC-013: a cached elevation-reason echo left over from an
    // impersonation session must not survive logout — assert the CACHE STORE
    // ITSELF is empty afterward, not merely that the logout call fired (a
    // regression that drops the cache-clear call but still logs out would
    // pass a weaker assertion).
    it('clears the impersonation elevation cache', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      setCachedElevationReason('reason from the impersonation session', 30_000);
      expect(getCachedElevationReason()).not.toBeNull();

      await useAuthStore.getState().logout();

      expect(getCachedElevationReason()).toBeNull();
    });

    it('clears the impersonation elevation cache even when the server /auth/logout call fails', async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'bryce@acme.com', password: 'password' });
      setCachedElevationReason('reason from the impersonation session', 30_000);
      server.use(
        http.post('/auth/logout', () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      );

      await useAuthStore.getState().logout();

      expect(getCachedElevationReason()).toBeNull();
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

  // RES-WEB-1: rehydrate() is the ONE call at app boot (main.tsx:43, blocking
  // first paint). It must classify a refreshAccessToken() failure the SAME way
  // client.ts's isAuthInvalidRefreshFailure / useTokenRefresh.ts's doRefresh
  // already do — 401/403 means the kf_refresh cookie is genuinely invalid;
  // everything else (5xx / network error / decode failure) means the backing
  // store is unreachable, NOT that the session is invalid. Previously rehydrate
  // caught ANY error and unconditionally cleared auth state, so a validly-
  // authenticated user reloading during an svc outage was indistinguishable
  // from a logged-out one.
  describe('rehydrate (P0: outage vs invalid-session classification)', () => {
    // Seed a stale in-memory session (as if this were a second rehydrate call,
    // or state a caller pre-populated) so "does NOT clear" is a meaningful
    // assertion rather than trivially true against already-empty defaults.
    function seedStaleSession(): void {
      useAuthStore.setState({
        accessToken: 'stale-token',
        user: {
          userId: 'u-bryce',
          emailOrUserName: 'bryce@acme.com',
          name: 'Bryce Deneen',
          preferredLanguage: 'en',
          preferredTheme: 'light',
          mustChangePassword: false,
        },
        userPermissions: [{ organizationId: null, permissions: [PermissionENUM.FLOW_EDIT] }],
        isAuthenticated: true,
      });
    }

    it('clears auth state on a 401 (refresh cookie genuinely invalid)', async () => {
      seedStaleSession();
      useAuthStore.setState({ dbUnavailable: true }); // must clear this too, not just leave it
      server.use(
        http.post('/auth/refresh_token', () => HttpResponse.json({ message: 'invalid' }, { status: 401 })),
      );

      await useAuthStore.getState().rehydrate();

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(false);
      expect(s.accessToken).toBeNull();
      expect(s.user).toBeNull();
      expect(s.userPermissions).toEqual([]);
      expect(s.dbUnavailable).toBe(false);
    });

    it('clears auth state on a 403', async () => {
      seedStaleSession();
      server.use(
        http.post('/auth/refresh_token', () => HttpResponse.json({ message: 'forbidden' }, { status: 403 })),
      );

      await useAuthStore.getState().rehydrate();

      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().accessToken).toBeNull();
    });

    it('does NOT clear state and flips dbUnavailable on a 5xx (backing-store outage)', async () => {
      seedStaleSession();
      server.use(
        http.post('/auth/refresh_token', () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      );

      await useAuthStore.getState().rehydrate();

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.accessToken).toBe('stale-token');
      expect(s.user?.userId).toBe('u-bryce');
      expect(s.dbUnavailable).toBe(true);
    });

    it('does NOT clear state and flips dbUnavailable on a network error (no response)', async () => {
      seedStaleSession();
      server.use(http.post('/auth/refresh_token', () => HttpResponse.error()));

      await useAuthStore.getState().rehydrate();

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.accessToken).toBe('stale-token');
      expect(s.dbUnavailable).toBe(true);
    });

    it('does NOT clear state and flips dbUnavailable on a decode failure (REFRESH_DECODE_FAILED)', async () => {
      seedStaleSession();
      server.use(
        http.post('/auth/refresh_token', () => HttpResponse.json({ accessToken: 'not-a-valid-jwt' })),
      );

      await useAuthStore.getState().rehydrate();

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.accessToken).toBe('stale-token');
      expect(s.dbUnavailable).toBe(true);
    });

    it('never throws — bootstrap always proceeds to mount regardless of failure class', async () => {
      server.use(
        http.post('/auth/refresh_token', () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      );
      await expect(useAuthStore.getState().rehydrate()).resolves.toBeUndefined();

      server.use(http.post('/auth/refresh_token', () => HttpResponse.json({}, { status: 401 })));
      await expect(useAuthStore.getState().rehydrate()).resolves.toBeUndefined();
    });

    it('a fresh cold boot with a valid cookie authenticates normally (control)', async () => {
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
              mustChangePassword: false,
            },
          }),
        ),
      );

      await useAuthStore.getState().rehydrate();

      const s = useAuthStore.getState();
      expect(s.isAuthenticated).toBe(true);
      expect(s.dbUnavailable).toBe(false);
    });
  });
});
