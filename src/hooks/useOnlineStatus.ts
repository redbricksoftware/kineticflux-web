import { useEffect, useState } from 'react';

/**
 * RW-POLISH-web-5: tracks `navigator.onLine` via the browser's 'online'/
 * 'offline' events. Deliberately dumb — no polling, no retry orchestration;
 * the axios/network error mapping (src/lib/httpError.ts) already handles
 * request-level failures. This is purely a passive connectivity signal for
 * UI affordances (e.g. OfflineBanner).
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return online;
}
