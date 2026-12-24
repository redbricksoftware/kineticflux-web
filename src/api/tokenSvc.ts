import type { TokenSvcConfig } from '@redbricksoftware/token-svc-ui';
import { getFreshAccessToken } from '@/auth/getFreshAccessToken';

// baseUrl is the prefix the lib prepends to every request — '/admin/token-svc'
// matches the svc proxy controllers (see svc/src/token-svc/) which then forward
// to token-svc on :3001 server-side. The library never holds a token-svc API
// key in the browser.
//
// Auth mode is 'header' (not 'cookie'): the kf_refresh cookie is scoped to
// `/auth` so it is never sent on `/admin/token-svc/*` requests, and the
// access token lives in the JS heap (Zustand) rather than a cookie. getHeaders
// routes through getFreshAccessToken() (RES-WEB-4b) rather than reading the
// store as a plain closure — token-svc-ui's http.ts awaits this getter, so an
// expired in-memory token triggers authStore's coalesced refresh before the
// request goes out instead of 401ing with no self-heal.
export function buildTokenSvcConfig(opts: {
  onError: (err: unknown) => void;
}): TokenSvcConfig {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return {
    baseUrl,
    apiStyle: 'bff',
    auth: {
      mode: 'header',
      getHeaders: async () => {
        const token = await getFreshAccessToken();
        return token ? { Authorization: `Bearer ${token}` } : ({} as Record<string, string>);
      },
    },
    onError: opts.onError,
  };
}
