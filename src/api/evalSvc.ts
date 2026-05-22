import type { EvalSvcConfig } from '@kineticflux/eval-svc-ui';
import { useAuthStore } from '@/auth/authStore';

// baseURL is the prefix the lib prepends to every request — '/admin/eval-svc'
// matches the svc proxy controller (see svc/src/eval-svc/) which forwards to
// eval-svc on :3002 server-side. The browser never calls eval-svc directly.
//
// Auth mode is 'header': the access token lives in the JS heap (Zustand) and
// is injected on every request through getHeaders(). This mirrors the pattern
// used by buildTokenSvcConfig in tokenSvc.ts.
export function buildEvalSvcConfig(opts: {
  onError: (err: unknown) => void;
}): EvalSvcConfig {
  const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  const baseURL = `${apiBase}/admin/eval-svc`;
  return {
    baseURL,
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
