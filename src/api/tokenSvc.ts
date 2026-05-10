import type { TokenSvcConfig } from '@kineticflux/token-svc-ui';
import { useAuthStore } from '@/auth/authStore';

// baseUrl is the prefix the lib prepends to every request — '/admin/token-svc'
// matches the svc proxy controllers (see svc/src/token-svc/) which then forward
// to token-svc on :3001 server-side. The library never holds a token-svc API
// key in the browser.
//
// Auth mode is 'header' (not 'cookie'): the kf_refresh cookie is scoped to
// `/auth` so it is never sent on `/admin/token-svc/*` requests, and the
// access token lives in the JS heap (Zustand) rather than a cookie. We pull
// it on every request through getHeaders() so token rotation Just Works.
export function buildTokenSvcConfig(opts: {
  onError: (err: unknown) => void;
}): TokenSvcConfig {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return {
    baseUrl,
    auth: {
      mode: 'header',
      getHeaders: async () => {
        const token = useAuthStore.getState().accessToken;
        return token ? { Authorization: `Bearer ${token}` } : ({} as Record<string, string>);
      },
    },
    onError: opts.onError,
  };
}
