import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { authenticatedFetchEventSource, FatalError } from '@/api/sse/authenticatedFetchEventSource';

// VITE_API_BASE_URL is the canonical base used by every other client
// (client.ts, useRunEvents, usePipelineRun). The previous env key was a typo
// that is never defined, so this resolved to '' in every environment — the
// vault SSE stream silently targeted window.origin instead of svc.
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export interface VaultSSEEvent {
  type: string;
  operationId?: string;
  timestamp: string;
  [key: string]: unknown;
}

export type VaultEventHandler = (event: VaultSSEEvent) => void;

// svc emits these named events on the vault stream. We dispatch by the SSE
// `event:` line and tag the parsed payload with the matching `type`.
const VAULT_EVENT_TYPES = new Set<string>([
  'rotation.started', 'rotation.progress', 'rotation.completed', 'rotation.failed',
  'migration.started', 'migration.progress', 'migration.completed', 'migration.failed',
  'vault.locked', 'vault.unlocked', 'shares.replaced',
]);

/**
 * Runtime shape guard for untrusted SSE payloads (web-08-F3).
 * The `timestamp` field is required by VaultSSEEvent; an absent or non-string
 * value would cause downstream sort/render bugs. Drop malformed events.
 */
const vaultSsePayloadSchema = z.object({
  timestamp: z.string(),
}).passthrough();

/**
 * Subscribe to the vault operations SSE stream for an org.
 *
 * Uses `authenticatedFetchEventSource` (not native `EventSource`) because svc's
 * VaultEventsController requires Bearer auth: native EventSource with
 * `withCredentials` only sends cookies, and the refresh cookie is path-scoped
 * to `/auth`, so the stream 401'd silently and RotateVaultWizard hung. The
 * wrapper injects the live access token on every (re)connect and refreshes on
 * 401, and reconnects on a clean close so the long-lived stream survives.
 */
export function useVaultEventSource(
  orgId: string,
  enabled: boolean,
  onEvent: VaultEventHandler,
) {
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled || !orgId) return;

    const ctrl = new AbortController();
    const url = `${API_BASE}/organizations/${orgId}/vault/events`;

    const start = async () => {
      try {
        await authenticatedFetchEventSource(url, {
          signal: ctrl.signal,
          // Long-lived operations stream: a clean close mid-rotation should
          // reconnect, not resolve and stop delivering progress events.
          reconnectOnClose: true,
          onmessage(ev) {
            if (!ev.event || !ev.data || !VAULT_EVENT_TYPES.has(ev.event)) return;
            try {
              const parsed = JSON.parse(ev.data);
              const result = vaultSsePayloadSchema.safeParse(parsed);
              if (!result.success) {
                // Payload missing required fields (e.g. timestamp) — drop it
                // rather than dispatching an event with undefined fields.
                return;
              }
              const data = result.data as VaultSSEEvent;
              onEventRef.current({ ...data, type: ev.event });
            } catch {
              // ignore JSON parse errors
            }
          },
          onerror(err) {
            // FatalError (dead session / non-retryable): stop. Anything else:
            // let the wrapper/library back off and reconnect.
            if (err instanceof FatalError) throw err;
          },
        });
      } catch {
        // FatalError or aborted — drop silently; the wizard surfaces its own
        // terminal state from the *.completed / *.failed events it received.
      }
    };
    void start();

    return () => {
      ctrl.abort();
    };
  }, [orgId, enabled]);
}
