import { useEffect } from 'react';
import { decodeAccessToken } from './jwt';
import { useAuthStore } from './authStore';

const PRE_EXPIRY_BUFFER_MS = 60_000;
// Spread refreshes across tabs/clients so a fleet of sessions that logged in at
// the same instant don't stampede /auth/refresh_token at the same millisecond.
const REFRESH_JITTER_MS = 15_000;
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

  useEffect(() => {
    if (!accessToken) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Feature-detect BroadcastChannel; on unsupported runtimes we fall back to
    // per-tab jitter only (each tab refreshes independently — coalescing in the
    // store still prevents same-tab duplicate calls).
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_CHANNEL) : null;

    const doRefresh = () => {
      refreshAccessToken()
        .then((newToken) => {
          // Tell follower tabs so they skip their own refresh round-trip.
          channel?.postMessage({ type: REFRESHED_MSG, accessToken: newToken } satisfies AuthBroadcast);
        })
        .catch(() => {
          void logout();
        });
    };

    // A leader tab refreshed: cancel our own timer and adopt the broadcast token
    // instead of racing the cookie rotation with a redundant request.
    if (channel) {
      channel.onmessage = (ev: MessageEvent<AuthBroadcast>) => {
        if (ev.data?.type === REFRESHED_MSG && ev.data.accessToken) {
          if (timer) clearTimeout(timer);
          applyBroadcastAccessToken(ev.data.accessToken);
        }
      };
    }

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
      void logout();
    }

    return () => {
      if (timer) clearTimeout(timer);
      channel?.close();
    };
  }, [accessToken, refreshAccessToken, applyBroadcastAccessToken, logout]);
}
