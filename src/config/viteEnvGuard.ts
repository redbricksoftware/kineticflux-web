/**
 * Pure, testable helpers for the env-driven security logic in vite.config.ts.
 * Kept out of the config so vitest can exercise them directly (no test imports
 * the config). Reads env from an explicit record — the config passes Vite's
 * `loadEnv()` result, NOT `process.env`, which Vite does not populate from .env
 * files. (roulette 2026-07-16 vite #79/#80/#96/#2-4)
 */
type Env = Record<string, string | undefined>;

/** The effective EventSource base the app actually connects to. */
export function effectiveSseBase(env: Env): string {
  return env.VITE_SSE_GATEWAY_URL || env.VITE_API_BASE_URL || '';
}

/**
 * In a production build, refuse a cleartext (non-https) effective SSE base —
 * EventSource carries bearer tokens, so http leaks them. Validates the SAME base
 * the SSE hooks resolve (VITE_SSE_GATEWAY_URL || VITE_API_BASE_URL).
 */
export function assertSecureSseBase(env: Env, mode: string): void {
  if (mode !== 'production') return;
  const base = effectiveSseBase(env);
  if (base && !base.startsWith('https://')) {
    throw new Error(
      'SSE base (VITE_SSE_GATEWAY_URL or VITE_API_BASE_URL) must be https:// in a production build',
    );
  }
}

/** Dev-server origin default when no explicit port is configured. */
export const DEV_SERVER_ORIGIN = 'http://localhost:5173';

/**
 * The SSE gateway origin to add to dev connect-src (empty when unset or same as
 * the dev server, which 'self' already covers).
 */
export function deriveSseGatewayOrigin(env: Env): string {
  const raw = env.VITE_SSE_GATEWAY_URL ?? '';
  if (!raw) return '';
  try {
    const { origin } = new URL(raw);
    return origin === DEV_SERVER_ORIGIN ? '' : origin;
  } catch {
    return '';
  }
}

/** The API origin the browser makes direct XHRs to (for dev connect-src). */
export function deriveApiOrigin(env: Env): string {
  const raw = env.VITE_API_BASE_URL ?? '';
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      /* fall through to default */
    }
  }
  return 'http://localhost:3000';
}
