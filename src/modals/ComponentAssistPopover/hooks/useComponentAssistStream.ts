import { useCallback } from 'react';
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
 *  - The AbortController is stored on `componentAssistStore` (not a local
 *    ref) so `store.close()` can abort the in-flight stream when the user
 *    dismisses the popover mid-flight. Aborting on rapid re-ask is handled
 *    the same way: a new consume() reads the prior controller off the store
 *    and aborts it before installing its own.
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
  return useCallback(
    async (vertexId: string, userPrompt: string) => {
      // Abort any in-flight stream (rapid re-ask) before starting a new one,
      // then publish the new controller so close() can find it.
      const store = useComponentAssistStore.getState();
      store.abortController?.abort();
      const controller = new AbortController();
      store.setAbortController(controller);
      store.setStreaming(true);
      store.setProposal(null);
      store.setError(null);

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
            // Self-aborted (rapid re-ask or popover close): swallow — whoever
            // aborted owns state from here on.
            if (controller.signal.aborted) return;
            const s = useComponentAssistStore.getState();
            s.setStreaming(false);
            s.setError({
              code: 'STREAM_ERROR',
              message: err instanceof Error ? err.message : 'Stream failed',
            });
            // Re-throwing tells fetchEventSource not to retry.
            throw err;
          },
        });
      } finally {
        // Only clear the store's controller if it's still ours — a newer
        // consume() may have already replaced it.
        const current = useComponentAssistStore.getState().abortController;
        if (current === controller) {
          useComponentAssistStore.getState().setAbortController(null);
        }
      }
    },
    [orgId, flowId],
  );
}
