import { useEffect, useRef, useState } from 'react';
import type { RunEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { authenticatedFetchEventSource, FatalError } from '@/api/sse/authenticatedFetchEventSource';

export type SSEStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

export interface RunEventStream {
  events: RunEvent[];
  status: SSEStatus;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const sseBase = (import.meta.env.VITE_SSE_GATEWAY_URL as string | undefined) || apiBase;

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
        await authenticatedFetchEventSource(url, {
          signal: ctrl.signal,
          openWhenHidden: true,
          onConnected() {
            setStatus('open');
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
            if (err instanceof FatalError) {
              setStatus('error');
              throw err;
            }
            // non-fatal: library retries; stay in 'connecting' state
          },
        });
      } catch {
        // FatalError or aborted — fall through; last known status retained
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
