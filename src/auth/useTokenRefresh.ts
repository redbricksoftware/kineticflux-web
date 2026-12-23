import { useEffect, useRef } from 'react';
import { decodeAccessToken } from './jwt';
import { useAuthStore } from './authStore';
import { httpStatusOf } from '@/lib/httpError';
import { loginPageForReturn } from './loadPage';

const PRE_EXPIRY_BUFFER_MS = 60_000;
// Spread refreshes across tabs/clients so a fleet of sessions that logged in at
// the same instant don't stampede /auth/refresh_token at the same millisecond.
const REFRESH_JITTER_MS = 15_000;
// After a TRANSIENT proactive-refresh failure (5xx / network / decode), wait
// this long before a SINGLE bounded retry. Not a loop — one re-attempt only, so
// a flapping svc can self-heal the session without a refresh storm.
const TRANSIENT_RETRY_MS = 30_000;
// Shared across all tabs of the same origin. The first tab whose timer fires
// performs the refresh and broadcasts the new token; the others adopt it.
const AUTH_CHANNEL = 'kf-auth';
const REFRESHED_MSG = 'kf-auth-refreshed';

interface AuthBroadcast {
  type: typeof REFRESHED_MSG;
  accessToken: string;
}

export function useTokenRefresh(): void {
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken);
  const applyBroadcastAccessToken = useAuthStore((s) => s.applyBroadcastAccessToken);
  const logout = useAuthStore((s) => s.logout);
  const setDbUnavailable = useAuthStore((s) => s.setDbUnavailable);

  // Lives longer than one token: a refresh changes the token before its promise settles, so a
  // channel of the effect below would be closed by the time the new token is sent (web-009-01).
  const channelRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    // Feature-detect BroadcastChannel; on unsupported runtimes we fall back to
    // per-tab jitter only (each tab refreshes independently — coalescing in the
    // store still prevents same-tab duplicate calls).
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL);
    channelRef.current = channel;
    // A leader tab refreshed: adopt its token instead of racing the cookie rotation with a
    // redundant request. The new token cancels our own timer.
    channel.onmessage = (ev: MessageEvent<AuthBroadcast>) => {
      if (ev.data?.type === REFRESHED_MSG && ev.data.accessToken) applyBroadcastAccessToken(ev.data.accessToken);
    };
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [applyBroadcastAccessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    // P0.1 (Task 0.4): classify a proactive-refresh failure the SAME way the
    // reactive interceptor in src/api/client.ts does — 401/403 means the
    // refresh cookie is genuinely invalid (tokenVersion mismatch, revoked) and
    // we log the user out; ANYTHING ELSE (5xx, network error, no response, or a
    // REFRESH_DECODE_FAILED with no `response`) is a transient backing-store
    // outage, so we KEEP the session and flip dbUnavailable. The previous
    // blanket `.catch(() => logout())` logged EVERY active session out on a
    // single transient svc blip — a mass-logout footgun.
    //
    // `allowRetry` makes the re-attempt strictly single-shot: the retry's own
    // failure does NOT schedule another (no unbounded loop).
    const doRefresh = (allowRetry = true) => {
      refreshAccessToken()
        .then((newToken) => {
          // Tell follower tabs so they skip their own refresh round-trip.
          channelRef.current?.postMessage({ type: REFRESHED_MSG, accessToken: newToken } satisfies AuthBroadcast);
        })
        .catch((err: unknown) => {
          const status = httpStatusOf(err);
          if (status === 401 || status === 403) {
            void logout(loginPageForReturn());
            return;
          }
          // Transient: keep the session; mirror client.ts's dbUnavailable signal
          // so resilient routes render a banner instead of bouncing to /login.
          setDbUnavailable(true);
          if (allowRetry) {
            retryTimer = setTimeout(() => {
              doRefresh(false);
            }, TRANSIENT_RETRY_MS);
          }
        });
    };

    try {
      const decoded = decodeAccessToken(accessToken);
      const base = decoded.exp * 1000 - Date.now() - PRE_EXPIRY_BUFFER_MS;
      const jitter = Math.random() * REFRESH_JITTER_MS;
      if (base <= 0) {
        doRefresh();
      } else {
        timer = setTimeout(doRefresh, base + jitter);
      }
    } catch {
      void logout(loginPageForReturn());
    }

    return () => {
      if (timer) clearTimeout(timer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [accessToken, refreshAccessToken, logout, setDbUnavailable]);
}
