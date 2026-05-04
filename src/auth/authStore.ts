import { create } from 'zustand';
import axios from 'axios';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { tokenStorage } from './tokenStorage';
import { decodeAccessToken } from './jwt';

export interface AuthUser {
  userId: string;
  emailOrUserName: string;
  name: string;
  preferredLanguage: string;
  preferredTheme: string;
}

export interface UserPermissionEntry {
  organizationId: string | null;
  permissions: PermissionENUM[];
}

export interface AuthStore {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  userPermissions: UserPermissionEntry[];
  isAuthenticated: boolean;

  login(input: { emailOrUserName: string; password: string }): Promise<void>;
  logout(): Promise<void>;
  refreshAccessToken(): Promise<void>;
  hasPermission(orgId: string | null, perm: PermissionENUM): boolean;
  rehydrate(): void;
  reset(): void;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const useAuthStore = create<AuthStore>((set, get) => {
  function applyTokens(accessToken: string, refreshToken: string, user: AuthUser | null) {
    const decoded = decodeAccessToken(accessToken);
    tokenStorage.set(accessToken, refreshToken);
    set({
      accessToken,
      refreshToken,
      user,
      userPermissions: decoded.userPermissions,
      isAuthenticated: true,
    });
  }

  return {
    user: null,
    accessToken: null,
    refreshToken: null,
    userPermissions: [],
    isAuthenticated: false,

    async login({ emailOrUserName, password }) {
      const res = await axios.post(`${apiBase}/auth/login`, { emailOrUserName, password });
      // Real backend returns only { accessToken, refreshToken } per Phase 2;
      // mocks may include a `user` object. When absent, derive a minimal user
      // record from the JWT — the full profile (name, theme, language) loads
      // on first /auth/profile fetch.
      const decoded = decodeAccessToken(res.data.accessToken);
      const userFromJwt: AuthUser = res.data.user ?? {
        userId: decoded.sub,
        emailOrUserName: decoded.username,
        name: '',
        preferredLanguage: 'en',
        preferredTheme: 'light',
      };
      applyTokens(res.data.accessToken, res.data.refreshToken, userFromJwt);
    },

    async logout() {
      const refreshTok = get().refreshToken;
      try {
        if (refreshTok) await axios.post(`${apiBase}/auth/logout`, { refreshToken: refreshTok });
      } catch {
        // best-effort; clear locally regardless
      }
      tokenStorage.clear();
      set({
        accessToken: null,
        refreshToken: null,
        user: null,
        userPermissions: [],
        isAuthenticated: false,
      });
    },

    async refreshAccessToken() {
      const refreshTok = get().refreshToken ?? tokenStorage.getRefreshToken();
      if (!refreshTok) throw new Error('No refresh token');
      const res = await axios.post(`${apiBase}/auth/refresh_token`, { refreshToken: refreshTok });
      applyTokens(res.data.accessToken, res.data.refreshToken, get().user);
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

    rehydrate() {
      const access = tokenStorage.getAccessToken();
      const refresh = tokenStorage.getRefreshToken();
      if (!access || !refresh) return;
      try {
        const decoded = decodeAccessToken(access);
        set({
          accessToken: access,
          refreshToken: refresh,
          userPermissions: decoded.userPermissions,
          isAuthenticated: true,
          user: {
            userId: decoded.sub,
            emailOrUserName: decoded.username,
            name: '',
            preferredLanguage: 'en',
            preferredTheme: 'light',
          },
        });
      } catch {
        tokenStorage.clear();
      }
    },

    reset() {
      tokenStorage.clear();
      set({
        accessToken: null,
        refreshToken: null,
        user: null,
        userPermissions: [],
        isAuthenticated: false,
      });
    },
  };
});
