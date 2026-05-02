import { useEffect } from 'react';
import { decodeAccessToken } from './jwt';
import { useAuthStore } from './authStore';

const PRE_EXPIRY_BUFFER_MS = 60_000;

export function useTokenRefresh(): void {
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    if (!accessToken) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const decoded = decodeAccessToken(accessToken);
      const ms = decoded.exp * 1000 - Date.now() - PRE_EXPIRY_BUFFER_MS;
      if (ms <= 0) {
        refreshAccessToken().catch(() => {
          void logout();
        });
      } else {
        timer = setTimeout(() => {
          refreshAccessToken().catch(() => {
            void logout();
          });
        }, ms);
      }
    } catch {
      void logout();
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [accessToken, refreshAccessToken, logout]);
}
