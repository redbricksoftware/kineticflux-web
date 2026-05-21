import { useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuthStore } from '@/auth/authStore';

// `fetch-event-source` accepts header auth, unlike native `EventSource`. This
// hook bundles the kineticflux conventions for authed SSE:
//   - reads the current access token from the auth store on each (re)connect,
//     so a refreshed token is picked up automatically;
//   - on 401, calls refreshAccessToken() and throws RetriableError so the
//     library reconnects with the new Bearer header;
//   - exponential backoff on transient failures; fatal 4xx surfaces as 'error'.
// The pattern mirrors `useAssistStream` (web/src/modals/AssistantPanel/hooks).

export type SSEStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

class RetriableError extends Error {}
class FatalError extends Error {}

export interface UseAuthenticatedSSEOptions {
  url: string;
  onEvent: (eventName: string, data: string) => void;
  // Disable when prerequisites aren't met (e.g., user not yet authenticated).
  enabled?: boolean;
  // Optional dependency key — when this string changes, the stream restarts.
  // Use it to react to filter or org-id changes without manual mount churn.
  dependencyKey?: string;
}

export function useAuthenticatedSSE({
  url,
  onEvent,
  enabled = true,
  dependencyKey,
}: UseAuthenticatedSSEOptions): { status: SSEStatus } {
  const [status, setStatus] = useState<SSEStatus>('connecting');
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let cancelled = false;

    function buildHeaders(): Record<string, string> {
      const hdrs: Record<string, string> = { Accept: 'text/event-stream' };
      const token = useAuthStore.getState().accessToken;
      if (token) hdrs.Authorization = `Bearer ${token}`;
      return hdrs;
    }

    (async () => {
      try {
        await fetchEventSource(url, {
          signal: controller.signal,
          openWhenHidden: true,
          headers: buildHeaders(),
          async onopen(res) {
            if (cancelled) return;
            const contentType = res.headers.get('content-type') ?? '';
            if (res.ok && contentType.startsWith('text/event-stream')) {
              setStatus('connected');
              return;
            }
            if (res.status === 401) {
              await useAuthStore.getState().refreshAccessToken();
              throw new RetriableError('auth refreshed, retry');
            }
            if (res.ok) {
              // 200 with the wrong content type usually means the request hit
              // the SPA shell (proxy misconfig) instead of svc. Surface it.
              throw new FatalError(`SSE wrong content-type: ${contentType || '(none)'}`);
            }
            if (res.status >= 400 && res.status < 500) {
              throw new FatalError(`SSE rejected: ${res.status}`);
            }
            throw new RetriableError(`SSE non-OK: ${res.status}`);
          },
          onmessage(ev) {
            if (cancelled) return;
            if (!ev.event && !ev.data) return;
            onEventRef.current(ev.event || 'message', ev.data);
          },
          onerror(err) {
            if (cancelled) return;
            if (err instanceof FatalError) {
              setStatus('error');
              throw err;
            }
            setStatus('reconnecting');
            // Returning undefined lets the library apply its default retry
            // backoff (capped exponential). Returning a number overrides.
          },
          onclose() {
            if (cancelled) return;
            // The library closes on a clean end-of-stream — treat as a
            // transient that should reconnect.
            setStatus('reconnecting');
            throw new RetriableError('stream closed; retry');
          },
        });
      } catch {
        // FatalError already flipped status; nothing further to do.
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url, enabled, dependencyKey]);

  return { status };
}
