import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlatformEventLogDTO } from '@kineticflux/shared-dto/platform/platformEventLog.dto';
import { client } from '@/api/client';
import { useAuthenticatedSSE, type SSEStatus } from '../sse/useAuthenticatedSSE';
import type { CursorPage } from './types';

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

function ssToTail(s: SSEStatus): StreamStatus {
  return s === 'connected' ? 'streaming' : s;
}

/**
 * Rows pulled from the REST list endpoint after a reconnect. 50 matches the
 * page size the event-log list view uses; a tail that was disconnected long
 * enough to miss more than 50 rows has a real gap the REST view is the right
 * tool for.
 */
const RECOVERY_PAGE_LIMIT = 50;

/**
 * Splice rows recovered after a reconnect into the tail, skipping any already
 * present. `items` arrives newest-first from the API and is appended
 * oldest-first, which is chronologically correct because recovery runs at the
 * moment the stream comes back — before any newer live frame can land.
 */
function mergeRecovered(prev: TailEntry[], items: PlatformEventLogDTO[]): TailEntry[] {
  const seen = new Set(prev.filter((e): e is Extract<TailEntry, { kind: 'log' }> => e.kind === 'log').map((e) => e.row.id));
  const missed = items.filter((row) => !seen.has(row.id)).reverse();
  if (missed.length === 0) return prev;
  const at = Date.now();
  return [...prev, ...missed.map((row) => ({ kind: 'log' as const, row, at }))].slice(-1000);
}

export function useEventLogStream(filters: UseEventLogStreamFilters) {
  const [entries, setEntries] = useState<TailEntry[]>([]);
  const filterKey = JSON.stringify(filters);

  // useAuthenticatedSSE restarts the stream whenever filterKey changes, but
  // `entries` only ever appends — without this, rows captured under the OLD
  // filter stayed rendered mixed in with newly-arriving filtered rows
  // (WEB-BUG-003). Adjust-state-during-render (not an effect): the sentinel
  // starts equal to the initial filterKey so mount never spuriously resets,
  // and converges immediately since the next render sees lastFilterKey===filterKey.
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey);
    setEntries([]);
  }

  const base = API_BASE ? API_BASE.replace(/\/$/, '') : window.location.origin;
  const url = new URL('/platform/event-log/stream', base);
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, v as string);
    }
  }

  const onEvent = useCallback((name: string, data: string) => {
    if (name === 'log') {
      let row: PlatformEventLogDTO;
      try {
        row = JSON.parse(data) as PlatformEventLogDTO;
      } catch {
        if (import.meta.env.DEV) {
          console.warn('[useEventLogStream] malformed log frame — skipping', data.slice(0, 120));
        }
        return;
      }
      setEntries((prev) => [...prev.slice(-999), { kind: 'log', row, at: Date.now() }]);
    } else if (name === 'gap') {
      let g: { droppedCount: number };
      try {
        g = JSON.parse(data) as { droppedCount: number };
      } catch {
        if (import.meta.env.DEV) {
          console.warn('[useEventLogStream] malformed gap frame — skipping', data.slice(0, 120));
        }
        return;
      }
      setEntries((prev) => [
        ...prev.slice(-999),
        { kind: 'gap', droppedCount: g.droppedCount, at: Date.now() },
      ]);
    }
  }, []);

  const { status } = useAuthenticatedSSE({
    url: url.toString(),
    onEvent,
    dependencyKey: filterKey,
  });

  // Redis pub/sub (which now feeds this tail cluster-wide — ADR 2026-08-02, P5)
  // is fire-and-forget: rows published while this connection was down are gone,
  // and nothing on the wire says so, because the `gap` frame only counts the
  // server's own per-tick backpressure drops. On every RE-connect, pull the most
  // recent page over REST and splice in whatever was missed.
  //
  // Deliberately not on the FIRST connect: a tail starts empty by design and
  // backfilling it would change what the page shows on open.
  const prevStatusRef = useRef<SSEStatus>('connecting');
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (status !== 'connected') return;
    if (prev === 'connected' || prev === 'connecting') return;

    let cancelled = false;
    void (async () => {
      try {
        const r = await client.get<CursorPage<PlatformEventLogDTO>>('/platform/event-log', {
          params: { limit: RECOVERY_PAGE_LIMIT, ...filters },
        });
        if (cancelled) return;
        setEntries((current) => mergeRecovered(current, r.data.items));
      } catch (err) {
        // Best-effort: the status indicator already tells the operator the
        // stream was interrupted, and the full REST view remains available.
        if (import.meta.env.DEV) {
          console.warn('[useEventLogStream] reconnect recovery fetch failed', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status, filterKey, filters]);

  return { entries, status: ssToTail(status) };
}
