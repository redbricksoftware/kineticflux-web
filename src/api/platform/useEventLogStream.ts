import { useCallback, useState } from 'react';
import type { PlatformEventLogDTO } from '@kineticflux/shared-dto/platform/platformEventLog.dto';
import { useAuthenticatedSSE, type SSEStatus } from '../sse/useAuthenticatedSSE';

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

  return { entries, status: ssToTail(status) };
}
