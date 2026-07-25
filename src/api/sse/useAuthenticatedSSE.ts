import { useEffect, useRef, useState } from 'react';
import { authenticatedFetchEventSource, FatalError } from './authenticatedFetchEventSource';

// Authenticated SSE hook built on the shared refresh-aware wrapper. The wrapper
// owns the conventions:
//   - reads the current access token from the auth store on each (re)connect;
//   - on 401, calls the SHARED coalescing refreshAccessToken() and reconnects
//     with the fresh Bearer (RetriableError); a failed refresh becomes a
//     FatalError instead of a 1Hz reconnect loop;
//   - a 401 that refresh does NOT fix (e.g. a JWT_ACCESS_SECRET divergence
//     between svc and sse-gateway) is capped at MAX_CONSECUTIVE_AUTH_RETRIES
//     consecutive refresh+retry cycles before giving up as FatalError —
//     WEB-SEC-002: this used to loop forever, refreshing once a second;
//   - real capped exponential backoff (computeBackoffMs) between reconnect
//     attempts — WEB-QUAL-006: previously a flat 1000ms regardless of how
//     many times the stream had already failed; fatal 4xx surfaces as 'error'.

export type SSEStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface UseAuthenticatedSSEOptions {
  url: string;
  onEvent: (eventName: string, data: string) => void;
  /**
   * Disable when prerequisites aren't met (e.g., user not yet authenticated).
   *
   * IMPORTANT — for finite streams (e.g. a single run's event log), callers
   * MUST derive `enabled` from the entity's terminal status and set it to
   * `false` once the run reaches a terminal state (COMPLETED, FAILED,
   * CANCELLED). Failing to do so causes a perpetual reconnect loop after the
   * server closes the stream.
   *
   * See CLAUDE.md memory note: "SSE hooks must re-key on entity status".
   * Reference implementation: RunEventsContext (canvas).
   */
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

    (async () => {
      try {
        await authenticatedFetchEventSource(url, {
          signal: controller.signal,
          openWhenHidden: true,
          reconnectOnClose: true,
          onConnected() {
            if (!cancelled) setStatus('connected');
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
            // Returning undefined lets authenticatedFetchEventSource apply its
            // own real capped exponential backoff (computeBackoffMs) — NOT the
            // underlying library's default, which is a flat 1000ms regardless
            // of retry count (WEB-QUAL-006). Returning a number overrides both.
          },
          onclose() {
            if (cancelled) return;
            // The library closes on a clean end-of-stream — treat as a
            // transient that should reconnect.
            setStatus('reconnecting');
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
