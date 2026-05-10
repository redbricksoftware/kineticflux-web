import type { TokenSvcConfig } from '@kineticflux/token-svc-ui';

// baseUrl '/api' targets the svc proxy module (see svc/src/token-svc/).
// The library never holds a token-svc API key in the browser; svc holds it server-side.
export function buildTokenSvcConfig(opts: {
  onError: (err: unknown) => void;
}): TokenSvcConfig {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
  return {
    baseUrl,
    auth: { mode: 'cookie' },
    onError: opts.onError,
  };
}
