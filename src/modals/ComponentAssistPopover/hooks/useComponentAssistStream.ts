import { useCallback, useRef } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useComponentAssistStore } from '../../../stores/componentAssistStore';
import { useAuthStore } from '@/auth/authStore';

/**
 * SSE consumer for the per-component Assist popover.
 *
 * POSTs `{ vertexId, userPrompt }` to
 * `/organizations/:orgId/flows/:flowId/component-assist/stream` and reads
 * server-sent events. The endpoint streams a single proposal flow:
 *
 *   tool-result  → { messageId, callId, result: { patch, rationale } } — the suggested config update
 *   error        → { code, message }
 *   done         → terminator (no payload)
 *
 * Implementation notes — mirrors `useAssistStream`:
 *  - `apiBase` prefix is required because `fetchEventSource` resolves bare
 *    paths against `window.origin`, not the axios `client.defaults.baseURL`.
 *  - Auth uses `useAuthStore.getState().accessToken` (Bearer header) — same
 *    as `useAssistStream` and `useRunEvents`.
 *  - `AbortController` cancels the prior in-flight stream when the user
 *    re-asks before the previous response finishes; the abort is swallowed
 *    in `onerror` so the new consume() owns state from there.
 */

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

interface ToolResultEventData {
  messageId: string;
  callId: string;
  result: {
    patch: Record<string, unknown>;
    rationale: string;
  };
}

interface ErrorEventData {
  code: string;
  message: string;
}

export function useComponentAssistStream(orgId: string, flowId: string) {
  // Tracks the current in-flight stream so a rapid re-ask aborts the previous
  // stream before kicking off a new one. Without this, the older stream's
  // `onmessage` handler keeps mutating the popover store after a new request
  // started, producing a stale proposal flashing over the new one.
  const abortRef = useRef<AbortController | null>(null);

  return useCallback(
    async (vertexId: string, userPrompt: string) => {
      // Abort any in-flight stream before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const { setStreaming, setProposal, setError } =
        useComponentAssistStore.getState();
      setStreaming(true);
      setProposal(null);
      setError(null);

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = useAuthStore.getState().accessToken;
      if (token) headers.Authorization = `Bearer ${token}`;

      const url = `${apiBase}/organizations/${orgId}/flows/${flowId}/component-assist/stream`;

      try {
        await fetchEventSource(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ vertexId, userPrompt }),
          openWhenHidden: true,
          signal: controller.signal,
          onmessage(ev) {
            if (!ev.event) return;
            if (ev.event === 'tool-result') {
              if (!ev.data) return;
              const data = JSON.parse(ev.data) as ToolResultEventData;
              useComponentAssistStore.getState().setProposal({
                callId: data.callId,
                patch: data.result.patch,
                rationale: data.result.rationale,
              });
            } else if (ev.event === 'error') {
              if (!ev.data) return;
              const data = JSON.parse(ev.data) as ErrorEventData;
              useComponentAssistStore.getState().setError({
                code: data.code,
                message: data.message,
              });
            } else if (ev.event === 'done') {
              useComponentAssistStore.getState().setStreaming(false);
            }
          },
          onerror(err) {
            // Self-aborted (rapid re-ask): swallow — the new consume() owns
            // state from here on.
            if (controller.signal.aborted) return;
            const store = useComponentAssistStore.getState();
            store.setStreaming(false);
            store.setError({
              code: 'STREAM_ERROR',
              message: err instanceof Error ? err.message : 'Stream failed',
            });
            // Re-throwing tells fetchEventSource not to retry.
            throw err;
          },
        });
      } finally {
        // Only clear the ref if a newer call hasn't already replaced us.
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [orgId, flowId],
  );
}
