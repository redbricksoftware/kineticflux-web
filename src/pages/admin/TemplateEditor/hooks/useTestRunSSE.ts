import { useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import type { RunEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import { useAuthStore } from '@/auth/authStore';

export type SSEStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

export interface RunEventStream {
  events: RunEvent[];
  status: SSEStatus;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const sseBase = (import.meta.env.VITE_SSE_GATEWAY_URL as string | undefined) || apiBase;

class FatalSSEError extends Error {}

export function useTestRunSSE(orgId: string | null, runId: string | null): RunEventStream {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [status, setStatus] = useState<SSEStatus>('idle');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!orgId || !runId) {
      abortRef.current?.abort();
      abortRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus('idle');
       
      setEvents([]);
      return;
    }

     
    setEvents([]);
     
    setStatus('connecting');

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const url = `${sseBase}/organizations/${encodeURIComponent(orgId)}/runs/${encodeURIComponent(runId)}/events`;

    const start = async () => {
      try {
        await fetchEventSource(url, {
          signal: ctrl.signal,
          openWhenHidden: true,
          headers: buildHeaders(),
          async onopen(res) {
            if (res.ok && res.headers.get('content-type')?.startsWith('text/event-stream')) {
               
              setStatus('open');
              return;
            }
            if (res.status === 401) {
              await useAuthStore.getState().refreshAccessToken();
              throw new Error('auth refreshed, retry');
            }
            if (res.status >= 400 && res.status < 500) {
              throw new FatalSSEError(`SSE rejected: ${res.status}`);
            }
            throw new Error(`SSE non-OK: ${res.status}`);
          },
          onmessage(ev) {
            if (!ev.event || !ev.data) return;
            try {
              const parsed = JSON.parse(ev.data) as RunEvent;
               
              setEvents((prev) => [...prev, parsed]);
            } catch {
              // ignore malformed frames
            }
          },
          onerror(err) {
            if (err instanceof FatalSSEError) {
               
              setStatus('error');
              throw err;
            }
            // non-fatal: library retries; stay in 'connecting' state
          },
        });
      } catch {
        // FatalSSEError or aborted — fall through; last known status retained
      }
    };

    void start();

    return () => {
      ctrl.abort();
       
      setStatus('closed');
    };
  }, [orgId, runId]);

  return { events, status };
}

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  const token = useAuthStore.getState().accessToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
