import { create } from 'zustand';
import axios, { AxiosError, type AxiosResponse } from 'axios';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { decodeAccessToken } from './jwt';
import { forgetSignedInTabStorage } from '@/lib/signedInTabStorage';
import { MUTE_KEY } from '@/stores/errorConsoleStore';
import { clearCachedElevationReason } from '@/auth/impersonation/elevationCache';
import { httpStatusOf } from '@/lib/httpError';
import { loadPage } from './loadPage';
import { isFromBeforeLastSignIn, isKnownForSure, rememberIfNewer, rememberSignIn, signInOf, storeLastSignInAgain } from './lastSignIn';
import { afterRunningRefresh, onRefreshOfOtherTab, refreshOnceAcrossTabs } from './refreshLock';
import { tellOtherTabs } from './sessionChannel';

// SECURITY (audit web-H2): the access token lives in JS heap (Zustand state)
// rather than localStorage to avoid persistent XSS exfiltration. It IS still
// readable by any script running on the page, so XSS would compromise it.
// Mitigations layered on top: short access-token TTL on the backend, httpOnly
// kf_refresh cookie path-scoped to /auth, and the production CSP served by
// CloudFront — committed at deploy/response-headers-policy.json (rationale in
// deploy/production-csp.md, regression-guarded by
// src/__tests__/deploy/productionCsp.test.ts; WEB-SEC-008). Do not move
// accessToken to localStorage/sessionStorage.

export interface AuthUser {
  userId: string;
  emailOrUserName: string;
  name: string;
  /** Null: the user never saved one. */
  preferredLanguage?: string | null;
  preferredTheme: string;
  // Server-enforced forced-password-change flag (PL-1). While true, svc 403s
  // every non-allowlisted route with `code: 'PASSWORD_CHANGE_REQUIRED'`; the
  // web-side gate (RequirePasswordChanged) redirects to /change-password.
  mustChangePassword: boolean;
}

export interface UserPermissionEntry {
  organizationId: string | null;
  permissions: PermissionENUM[];
}

export interface AuthStore {
  user: AuthUser | null;
  accessToken: string | null;
  userPermissions: UserPermissionEntry[];
  isAuthenticated: boolean;
  // True while a shared /auth/refresh_token call is in flight. Route guards
  // read this so they render a neutral loading state instead of flashing
  // NotAuthorized while decoded-token claims are momentarily absent.
  isRefreshing: boolean;
  // True when /auth/refresh_token last failed with a 5xx or network error
  // (i.e., the backing service is unreachable, NOT that the refresh cookie
  // is invalid). Routes that should survive a backing-store outage — most
  // notably /platform/health — render a "DB unavailable" banner off this
  // flag instead of being redirected to /login. Clears on the next
  // successful refresh.
  dbUnavailable: boolean;
  // True from the end of a session until the page is loaded anew. Providers
  // draws nothing then, so that nothing of one person is seen by the next.
  isLeaving: boolean;

  /** `next`: the page to go to if this ends the session of somebody else. */
  login(input: { emailOrUserName: string; password: string }, next?: string): Promise<void>;
  /** Signs out and loads `next`. */
  logout(next?: string): Promise<void>;
  /**
   * Ends the session on this page and loads `to` in a new document. For every
   * change of whose data this is: sign-out, expiry, another user, impersonation.
   * Whatever a page holds goes with its document, so nobody has to list it.
   */
  leave(to: string): void;
  refreshAccessToken(): Promise<string>;
  /**
   * Adopt an access token that another tab obtained via /auth/refresh_token and
   * broadcast over the cross-tab channel. Lets follower tabs skip their own
   * refresh round-trip (and avoid racing the cookie rotation) while keeping the
   * in-memory token current. Decodes for permissions; keeps the existing user.
   */
  applyBroadcastAccessToken(accessToken: string): void;
  /**
   * Adopt a freshly-issued access token + user in one shot (no decode
   * fallback). Used by the change-password success flow (Task 9), which
   * receives `{ accessToken, user }` from `POST /auth/change-password` with
   * `user.mustChangePassword` already cleared server-side.
   */
  applySession(accessToken: string, user: AuthUser): void;
  /** Patch fields on the cached signed-in user (e.g. after editing Profile). */
  updateUser(patch: Partial<AuthUser>): void;
  hasPermission(orgId: string | null, perm: PermissionENUM): boolean;
  rehydrate(): Promise<void>;
  setDbUnavailable(v: boolean): void;
  reset(): void;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
// RES-WEB-4a: mirrors client.ts's timeout rationale — a hung /auth/* request
// (login, refresh, logout) previously had no ceiling either.
const apiTimeoutMs = Number(import.meta.env.VITE_API_TIMEOUT_MS) || 20_000;

// All auth-cookie-touching requests must ride with credentials so the browser
// includes/accepts the kf_refresh HttpOnly cookie set by svc.
// Exported for tests only (authClient.test.ts) — nothing else should reach
// into this instance directly; go through the store's login/logout/refresh
// methods instead.
export const authClient = axios.create({ withCredentials: true, timeout: apiTimeoutMs });

// Single in-flight refresh promise. svc rotates the kf_refresh cookie on every
// /auth/refresh_token call, so N concurrent refreshes would invalidate each
// other's session. Coalescing collapses them into one network request whose
// resolved access token is shared by all callers (axios interceptor + every SSE
// hook). Cleared on success OR failure so the next call retries.
// refreshOnceAcrossTabs does the same between the tabs, which share the cookie.
let refreshPromise: Promise<string> | null = null;

const SIGNED_OUT = {
  accessToken: null,
  user: null,
  userPermissions: [],
  isAuthenticated: false,
  dbUnavailable: false,
} satisfies Partial<AuthStore>;

function isOfPersonBefore(accessToken: string): boolean {
  try {
    return isFromBeforeLastSignIn(signInOf(decodeAccessToken(accessToken)));
  } catch {
    return false; // a broken token has its own error
  }
}

interface RefreshAnswer {
  accessToken: string;
  user?: AuthUser;
}

/** For a page that svc could not tell who is signed in: takes the session that another tab gets. Returns what stops it. */
export function takeSessionOfOtherTab(): () => void {
  return onRefreshOfOtherTab<RefreshAnswer>(({ accessToken, user }) => {
    if (user && !isOfPersonBefore(accessToken)) useAuthStore.getState().applySession(accessToken, user);
  });
}

/** For callers whose page is about to go: they must neither go on nor report an error. */
const never = () => new Promise<never>(() => {});

export const useAuthStore = create<AuthStore>((set, get) => {
  /** False if the token is not for this page: it is of somebody else, or the session has ended. */
  function applyAccessToken(accessToken: string, user: AuthUser | null, next = '/home'): boolean {
    const decoded = decodeAccessToken(accessToken);
    if (get().isLeaving) return false;
    rememberIfNewer(signInOf(decoded));
    const current = get().user;
    if (current && current.userId !== decoded.sub) {
      get().leave(next);
      return false;
    }
    set({
      accessToken,
      user,
      userPermissions: decoded.userPermissions,
      isAuthenticated: true,
      dbUnavailable: false,
    });
    return true;
  }

  return {
    user: null,
    accessToken: null,
    userPermissions: [],
    isAuthenticated: false,
    isRefreshing: false,
    dbUnavailable: false,
    isLeaving: false,

    async login({ emailOrUserName, password }, next) {
      const res = await afterRunningRefresh(() => authClient.post(`${apiBase}/auth/login`, { emailOrUserName, password }));
      // Real backend returns { accessToken, user } and sets kf_refresh cookie;
      // mocks may shape user differently. When absent, derive a minimal user
      // record from the JWT — the full profile loads on first /auth/profile fetch.
      const decoded = decodeAccessToken(res.data.accessToken);
      const userFromJwt: AuthUser = res.data.user ?? {
        userId: decoded.sub,
        // decodeAccessToken now validates `username` is a string, but a token
        // could legitimately carry an empty one — fall back to the subject id so
        // emailOrUserName is never blank (the UserMenu renders it directly).
        emailOrUserName: decoded.username || decoded.sub,
        name: '',
        preferredTheme: 'light',
        mustChangePassword: false,
      };
      const signIn = signInOf(decoded);
      rememberSignIn(signIn);
      tellOtherTabs({ type: 'signed-in', ...signIn });
      if (!applyAccessToken(res.data.accessToken, userFromJwt, next)) await never();
    },

    async logout(next = '/login') {
      try {
        await authClient.post(`${apiBase}/auth/logout`);
      } catch {
        // best-effort; clear locally regardless
      }
      tellOtherTabs({ type: 'signed-out' });
      get().leave(next);
    },

    leave(to) {
      if (get().isLeaving) return;
      set({ ...SIGNED_OUT, isLeaving: true });
      // Clear the muted error-console IDs so the next user on this tab does
      // not inherit suppressed entries from the previous session.
      try { sessionStorage.removeItem(MUTE_KEY); } catch { /* sessionStorage unavailable */ }
      // WEB-SEC-013: the impersonation elevation-reason echo must not survive
      // a logout — an admin's justification for one session must never be
      // visible to (or, pre-WEB-SEC-004, reusable by) whatever session comes
      // next on this tab.
      clearCachedElevationReason();
      forgetSignedInTabStorage();
      storeLastSignInAgain();
      loadPage(to);
    },

    async refreshAccessToken() {
      // Coalesce concurrent callers onto a single in-flight request.
      if (refreshPromise) return refreshPromise;
      set({ isRefreshing: true });
      refreshPromise = (async () => {
        const ask = () => refreshOnceAcrossTabs(async () =>
          // Would rotate the cookie under the page that is being loaded. Asked here,
          // for the page may be left while it waits for its turn.
          get().isLeaving
            ? undefined
            : (await authClient.post<RefreshAnswer>(`${apiBase}/auth/refresh_token`)).data,
        );
        let data = await ask();
        if (data && isOfPersonBefore(data.accessToken)) data = await ask(); // by now the cookie may be the right one
        if (data === undefined) return never();
        if (isOfPersonBefore(data.accessToken)) {
          // Otherwise nobody is signed in on this page, and the session goes on for the other tabs.
          if (isKnownForSure()) await authClient.post(`${apiBase}/auth/logout`).catch(() => undefined);
          throw new AxiosError('The session is of the person before', undefined, undefined, undefined, { status: 401 } as AxiosResponse);
        }
        // svc returns { accessToken, user } from refresh_token (same shape as login).
        // On page reload get().user is null, so we must take the user from the
        // response — otherwise the UserMenu falls back to its '?' placeholder.
        //
        // SECURITY/UX (Task 0.4, P0.1): a malformed/expired access token in an
        // otherwise-200 response would throw out of decodeAccessToken as a bare
        // Error. The proactive refresh classifier in useTokenRefresh keys on
        // httpStatusOf (axios `response.status`), so a bare Error would be
        // treated as "no status → outage" — which is the behavior we want, but
        // we make it explicit and self-documenting: re-throw as a clearly
        // TRANSIENT error with NO `response` (so it is never mistaken for an
        // auth-invalid 401/403) and a stable code. Decode failures thus keep the
        // session, exactly like a 5xx.
        let decoded: ReturnType<typeof decodeAccessToken>;
        try {
          decoded = decodeAccessToken(data.accessToken);
        } catch (cause) {
          const err = new Error('Refresh succeeded but the access token failed to decode', {
            cause,
          });
          (err as Error & { code?: string }).code = 'REFRESH_DECODE_FAILED';
          throw err;
        }
        const userFromResponse: AuthUser = data.user ?? get().user ?? {
          userId: decoded.sub,
          emailOrUserName: decoded.username,
          name: '',
          preferredTheme: 'light',
          mustChangePassword: false,
        };
        // The cookie is now of another session, or this one has ended. A caller that
        // went on would repeat a request of the one person as the other.
        if (!applyAccessToken(data.accessToken, userFromResponse)) return never();
        return data.accessToken;
      })().finally(() => {
        refreshPromise = null;
        set({ isRefreshing: false });
      });
      return refreshPromise;
    },

    applyBroadcastAccessToken(accessToken) {
      applyAccessToken(accessToken, get().user);
    },

    applySession(accessToken, user) {
      applyAccessToken(accessToken, user);
    },

    updateUser(patch) {
      set((state) => (state.user ? { user: { ...state.user, ...patch } } : state));
    },

    hasPermission(orgId, perm) {
      const entries = get().userPermissions;
      // SUPER_ADMIN_SUPER_ADMIN → always true
      if (entries.some((e) => e.permissions.includes(PermissionENUM.SUPER_ADMIN_SUPER_ADMIN))) return true;
      // Platform-level entries grant for any orgId
      if (entries.some((e) => e.organizationId === null && e.permissions.includes(perm))) return true;
      // Org-scoped match
      if (orgId && entries.some((e) => e.organizationId === orgId && e.permissions.includes(perm))) return true;
      return false;
    },

    async rehydrate() {
      // The kf_refresh cookie is HttpOnly — the only way to know whether we have
      // a live session is to ask the server. On 200 we receive a fresh access
      // token. On failure, classify the SAME way client.ts's
      // isAuthInvalidRefreshFailure / useTokenRefresh.ts's doRefresh already do:
      // 401/403 means the refresh cookie is genuinely invalid, so we clear auth
      // and let RequireAuth route to /login. Anything else (5xx / network error
      // / REFRESH_DECODE_FAILED, which carries no `response` on purpose — see
      // refreshAccessToken above) means the backing store is unreachable, NOT
      // that the session is invalid — clearing here would bounce a validly-
      // authenticated user reloading during an outage to /login
      // indistinguishably from "you were logged out". Keep whatever auth state
      // is already in memory and flip dbUnavailable so RequireAuth/routes can
      // render an outage affordance instead. This never throws either way —
      // main.tsx awaits it before first paint.
      try {
        await get().refreshAccessToken();
      } catch (e) {
        const status = httpStatusOf(e);
        if (status === 401 || status === 403) {
          set(SIGNED_OUT);
        } else {
          set({ dbUnavailable: true });
        }
      }
    },

    setDbUnavailable(v) {
      set({ dbUnavailable: v });
    },

    reset() {
      refreshPromise = null; // one that a page left behind never settles
      set({ ...SIGNED_OUT, isLeaving: false });
    },
  };
});
