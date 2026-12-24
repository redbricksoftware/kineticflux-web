import type { EvalSvcConfig } from '@redbricksoftware/eval-svc-ui/provider';
import { getFreshAccessToken } from '@/auth/getFreshAccessToken';

// baseURL is the prefix the lib prepends to every request — '/admin/eval-svc'
// matches the svc proxy controller (see svc/src/eval-svc/) which forwards to
// eval-svc on :3002 server-side. The browser never calls eval-svc directly.
//
// Auth mode is 'header': the access token lives in the JS heap (Zustand).
// getHeaders routes through getFreshAccessToken() (RES-WEB-4b) rather than
// reading the store as a plain closure — see tokenSvc.ts's buildTokenSvcConfig
// for the full rationale (mirrored here).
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
        const token = await getFreshAccessToken();
        return token ? { Authorization: `Bearer ${token}` } : ({} as Record<string, string>);
      },
    },
    onError: opts.onError,
  };
}
