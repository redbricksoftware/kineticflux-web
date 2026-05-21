import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/auth/authStore';
import { getCachedElevationReason, setCachedElevationReason } from '@/auth/impersonation/elevationCache';
import { promptElevationReason } from '@/auth/impersonation/elevationPrompt';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const client = axios.create({ baseURL: apiBase, withCredentials: true });

// Module-level mirror of "is the admin currently impersonating?". Updated by
// AppShell via an effect on useImpersonationCurrent. The axios interceptor
// reads from this without coupling to React.
let impersonationActive = false;
export function setImpersonationActiveMirror(active: boolean): void {
  impersonationActive = active;
}

const ELEVATION_REASON_CACHE_TTL_MS = 30_000;

function describeRequest(cfg: { method?: string; url?: string }): string {
  return `${(cfg.method ?? 'GET').toUpperCase()} ${cfg.url ?? ''}`;
}

client.interceptors.request.use(async (cfg) => {
  // 1) Auth bearer — preserved from the prior synchronous interceptor.
  const token = useAuthStore.getState().accessToken;
  if (token) {
    cfg.headers = cfg.headers ?? {};
    (cfg.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  // 2) Elevation headers on non-GET requests during impersonation.
  const method = (cfg.method ?? 'get').toLowerCase();
  if (method === 'get' || method === 'head' || method === 'options') return cfg;
  if (!impersonationActive) return cfg;

  // Skip control-plane endpoints — impersonation start/end and auth refresh/logout
  // must not require their own elevation header.
  if (cfg.url?.startsWith('/platform/impersonate')) return cfg;
  if (cfg.url?.startsWith('/auth/')) return cfg;

  const cached = getCachedElevationReason();
  if (cached) {
    cfg.headers = cfg.headers ?? {};
    (cfg.headers as Record<string, string>)['X-Impersonation-Elevate'] = '1';
    (cfg.headers as Record<string, string>)['X-Impersonation-Reason'] = cached.reason;
    return cfg;
  }

  const reason = await promptElevationReason(describeRequest(cfg));
  if (!reason) {
    const err = new Error('Elevation canceled by user');
    (err as Error & { code?: string }).code = 'ELEVATION_CANCELED';
    throw err;
  }
  setCachedElevationReason(reason, ELEVATION_REASON_CACHE_TTL_MS);
  cfg.headers = cfg.headers ?? {};
  (cfg.headers as Record<string, string>)['X-Impersonation-Elevate'] = '1';
  (cfg.headers as Record<string, string>)['X-Impersonation-Reason'] = reason;
  return cfg;
});

let refreshPromise: Promise<void> | null = null;

// When /auth/refresh_token fails, distinguish:
//   - 401/403  → the refresh cookie is genuinely invalid. Logout + redirect.
//   - 5xx / network error / no response → the svc or its backing store is
//     unreachable. Setting dbUnavailable lets resilient routes (e.g.
//     /platform/health) render a banner instead of bouncing to /login.
//     The original request still throws so callers see the failure; we
//     just don't destroy the in-memory session.
function isAuthInvalidRefreshFailure(e: unknown): boolean {
  const status = (e as AxiosError | undefined)?.response?.status;
  return status === 401 || status === 403;
}

client.interceptors.response.use(undefined, async (err: AxiosError) => {
  const original = err.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
  if (!original || err.response?.status !== 401 || original._retry) throw err;
  if (original.url?.includes('/auth/refresh_token') || original.url?.includes('/auth/login')) throw err;

  original._retry = true;
  refreshPromise ??= useAuthStore
    .getState()
    .refreshAccessToken()
    .catch(async (e) => {
      if (isAuthInvalidRefreshFailure(e)) {
        await useAuthStore.getState().logout();
        if (typeof window !== 'undefined') {
          window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        }
      } else {
        useAuthStore.getState().setDbUnavailable(true);
      }
      throw e;
    })
    .finally(() => {
      refreshPromise = null;
    });

  await refreshPromise;
  return client.request(original);
});
