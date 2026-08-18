import { decodeAccessToken } from './jwt';
import { useAuthStore } from './authStore';

/**
 * Returns a not-expired access token for callers that need one to make a
 * single, immediate outbound request.
 *
 * RES-WEB-4b: token-svc-ui / eval-svc-ui's `getHeaders()` used to read
 * `useAuthStore.getState().accessToken` as a plain closure. Those libraries
 * deliberately do NOT own token refresh (they 401 straight through — see
 * token-svc-ui's http.ts), so if the in-memory token expired *between*
 * useTokenRefresh's proactive-refresh attempts (its TRANSIENT_RETRY_MS
 * single-shot retry window can elapse without curing a flapping outage) the
 * ui-lib fed a dead Bearer with no self-heal — the panel 401ed and stayed
 * that way until a manual reload.
 *
 * Reuses authStore's already-coalesced `refreshAccessToken()` — the SAME
 * single-flight promise shared by the axios client's 401 retry and every SSE
 * hook — so N concurrent callers (e.g. several ui-lib queries firing at once)
 * trigger at most one network round-trip.
 *
 * On a failed refresh this returns whatever is left in memory (possibly the
 * stale/expired token, possibly null) rather than throwing: this helper must
 * never decide to log the user out or flip dbUnavailable — that
 * classification stays owned by useTokenRefresh.ts / client.ts. The resulting
 * request 401s naturally and the ui-lib's own onError path takes it from
 * there.
 */
export async function getFreshAccessToken(): Promise<string | null> {
  const { accessToken, refreshAccessToken } = useAuthStore.getState();
  if (accessToken && isFresh(accessToken)) return accessToken;
  try {
    return await refreshAccessToken();
  } catch {
    return useAuthStore.getState().accessToken;
  }
}

function isFresh(token: string): boolean {
  try {
    // decodeAccessToken throws on an expired (past its skew-tolerant window)
    // or structurally-invalid token — either way, not usable as-is.
    decodeAccessToken(token);
    return true;
  } catch {
    return false;
  }
}
