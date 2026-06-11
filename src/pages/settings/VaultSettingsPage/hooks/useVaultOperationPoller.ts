/**
 * Poll backstop for vault async operations (migration / rotation).
 *
 * The progress views subscribe to the vault SSE stream to receive real-time
 * `migration.completed` / `rotation.completed` events. However, there is a
 * subscribe-after-trigger race: the operationId is only known AFTER the POST
 * that kicks off the operation returns (202 Accepted), so the EventSource is
 * opened AFTER the POST, and svc may publish the terminal SSE event BEFORE
 * the connection is established — the cursorless subscriber never sees it →
 * permanent spinner (H50 / web-35-F1).
 *
 * This hook is the correctness backstop: it polls `GET /vault/status` on a
 * fixed interval and calls the appropriate resolver when the authoritative
 * server state reports the operation has finished — regardless of whether the
 * SSE terminal event was delivered. SSE remains the fast path; this closes the
 * race window.
 *
 * Cleanup contract:
 * - The interval is cleared on unmount (no leak).
 * - The interval is also cleared once the resolver fires (no post-terminal polling).
 * - A `resolved` guard prevents the resolver from being called more than once
 *   (SSE fast-path + poll backstop may both see a terminal state in quick
 *   succession on slow networks).
 */
import { useEffect, useRef } from 'react';
import { client } from '@/api/client';
import type { VaultStatusView } from '@/api/orgVault';

/** How often to poll (ms). 3 s is intentionally conservative — svc handles
 *  this endpoint at O(1), and the operations themselves take seconds to minutes
 *  so tight polling would add no value. */
const POLL_INTERVAL_MS = 3_000;

type Resolver = () => void;

export interface UseVaultOperationPollerOptions {
  orgId: string;
  /** Whether the operation is still active. Set false after the resolver fires
   * (e.g., derived from the component's own terminal-state flag) to stop the
   * effect re-subscribing. */
  enabled: boolean;
  /** Return true when `status` indicates the operation has completed. */
  isCompleted: (status: VaultStatusView) => boolean;
  /** Called at most once when `isCompleted` first returns true. */
  onCompleted: Resolver;
}

/**
 * Poll `GET /organizations/:orgId/vault/status` on a fixed interval.
 * Resolves via `onCompleted` when `isCompleted(status)` returns true.
 *
 * Safe to call even before the operation truly starts: `isCompleted` can
 * return false for the first N polls until svc acknowledges the operation is
 * done. An initial check runs immediately on mount so an already-complete
 * operation (race already lost) is detected without waiting one full interval.
 */
export function useVaultOperationPoller({
  orgId,
  enabled,
  isCompleted,
  onCompleted,
}: UseVaultOperationPollerOptions): void {
  // Stable ref for callbacks so the interval closure doesn't stale-close.
  const isCompletedRef = useRef(isCompleted);
  const onCompletedRef = useRef(onCompleted);
  useEffect(() => { isCompletedRef.current = isCompleted; }, [isCompleted]);
  useEffect(() => { onCompletedRef.current = onCompleted; }, [onCompleted]);

  useEffect(() => {
    if (!enabled || !orgId) return;

    let cancelled = false;
    let resolved = false;

    const check = async () => {
      if (cancelled || resolved) return;
      try {
        const res = await client.get<VaultStatusView>(`/organizations/${orgId}/vault/status`);
        if (cancelled || resolved) return;
        if (isCompletedRef.current(res.data)) {
          resolved = true;
          onCompletedRef.current();
        }
      } catch {
        // Transient poll error — ignore and retry on next tick.
      }
    };

    // Immediate first check (handles the case where the operation already
    // finished before the progress view mounted).
    void check();

    const id = setInterval(() => { void check(); }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [orgId, enabled]);
}
