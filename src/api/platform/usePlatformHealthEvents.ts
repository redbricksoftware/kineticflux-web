import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { platformHealthQueryKey } from './usePlatformHealth';

// Derives the SSE base from the same VITE_API_BASE_URL that apiClient uses.
// In dev (no VITE_API_BASE_URL set) this is '' and the Vite proxy handles
// the /platform/* path. In prod it will be the full API origin.
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export type HealthStreamStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

export function usePlatformHealthEvents(): { connected: boolean; status: HealthStreamStatus } {
  const qc = useQueryClient();
  const [status, setStatus] = useState<HealthStreamStatus>('connecting');
  const esRef = useRef<EventSource | null>(null);
  const retryRef = useRef(1000);

  useEffect(() => {
    let cancelled = false;

    function connect() {
      if (cancelled) return;

      const base = API_BASE
        ? API_BASE.replace(/\/$/, '')
        : window.location.origin;
      const url = new URL('/platform/health/events', base);

      // withCredentials sends the kf_refresh HttpOnly cookie alongside the
      // EventSource request. The access-token bearer is NOT available to
      // EventSource (no way to set Authorization header), so the svc endpoint
      // must accept the same cookie-based auth the refresh path uses.
      // Pattern mirrors useEventLogStream.ts (the existing SSE precedent).
      const es = new EventSource(url.toString(), { withCredentials: true });
      esRef.current = es;

      es.addEventListener('open', () => {
        if (cancelled) { es.close(); return; }
        setStatus('connected');
        retryRef.current = 1000;
      });

      es.addEventListener('transition', () => {
        if (cancelled) return;
        void qc.invalidateQueries({ queryKey: platformHealthQueryKey });
      });

      es.addEventListener('error', () => {
        es.close();
        if (cancelled) return;
        setStatus('reconnecting');
        const delay = retryRef.current;
        retryRef.current = Math.min(retryRef.current * 2, 30_000);
        setTimeout(connect, delay);
      });
    }

    connect();

    return () => {
      cancelled = true;
      esRef.current?.close();
      esRef.current = null;
    };
  }, [qc]);

  return { connected: status === 'connected', status };
}
