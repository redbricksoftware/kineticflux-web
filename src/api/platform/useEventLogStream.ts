import { useEffect, useRef, useState } from 'react';
import type { PlatformEventLogDTO } from '@kineticflux/shared-dto/dist/platform/platformEventLog.dto';

export interface UseEventLogStreamFilters {
  eventName?: string;
  organizationId?: string;
  actorUserId?: string;
  redactionStatus?: string;
}

export type TailEntry =
  | { kind: 'log'; row: PlatformEventLogDTO; at: number }
  | { kind: 'gap'; droppedCount: number; at: number };

export type StreamStatus = 'connecting' | 'streaming' | 'reconnecting' | 'error';

// Derives the SSE base from the same VITE_API_BASE_URL that apiClient uses.
// In dev (no VITE_API_BASE_URL set) this is '' and the Vite proxy handles
// the /platform/* path. In prod it will be the full API origin.
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export function useEventLogStream(filters: UseEventLogStreamFilters) {
  const [entries, setEntries] = useState<TailEntry[]>([]);
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const esRef = useRef<EventSource | null>(null);
  const retryRef = useRef(1000);
  // Stable serialised key — avoids re-running the effect on every render
  // while still reacting to filter value changes.
  const filterKey = JSON.stringify(filters);

  useEffect(() => {
    let cancelled = false;

    function connect() {
      if (cancelled) return;

      const base = API_BASE
        ? API_BASE.replace(/\/$/, '') // strip trailing slash if present
        : window.location.origin;
      const url = new URL('/platform/event-log/stream', base);

      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== '') {
          url.searchParams.set(k, v as string);
        }
      }

      const es = new EventSource(url.toString(), { withCredentials: true });
      esRef.current = es;

      es.addEventListener('open', () => {
        if (cancelled) { es.close(); return; }
        setStatus('streaming');
        retryRef.current = 1000;
      });

      es.addEventListener('log', (ev: MessageEvent) => {
        if (cancelled) return;
        const row = JSON.parse(ev.data) as PlatformEventLogDTO;
        setEntries((prev) => [...prev.slice(-999), { kind: 'log', row, at: Date.now() }]);
      });

      es.addEventListener('gap', (ev: MessageEvent) => {
        if (cancelled) return;
        const data = JSON.parse(ev.data) as { droppedCount: number };
        setEntries((prev) => [
          ...prev.slice(-999),
          { kind: 'gap', droppedCount: data.droppedCount, at: Date.now() },
        ]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  return { entries, status };
}
