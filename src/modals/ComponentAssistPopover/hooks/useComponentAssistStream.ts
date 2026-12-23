import { useCallback } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useComponentAssistStore } from '../../../stores/componentAssistStore';
import { useAuthStore } from '@/auth/authStore';

/**
 * SSE consumer for the per-component Assist popover.
 *
 * POSTs `{ vertexId, userPrompt, settings }` to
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

// Mirrors useAssistStream's POST-stream error taxonomy: RetriableError tells
// fetch-event-source to back off and reconnect (a refreshed token only); FatalError
// stops the stream. The library retries without a limit, and each request that
// reaches svc runs the model, so a 5xx is not retried. Both are POST streams, so they cannot route through the GET-only
// `authenticatedFetchEventSource` wrapper — the onopen handler is inlined here.
class RetriableError extends Error {}
class FatalError extends Error {
  readonly code: string;
  constructor(message: string, code = 'STREAM_ERROR') {
    super(message);
    this.code = code;
  }
}

/** What the codes of a refusal without one of svc's own mean here. A 404 is a step that is not saved yet. */
const CODE_OF_STATUS: Record<number, string> = { 403: 'tool_permission_denied', 404: 'step_not_found', 429: 'rate_limited' };

/**
 * The refusal with the code of svc, such as `assist_disabled`, for which there is a text. A 5xx is an answer
 * too, so the connection was not lost: the model failed before its first word, or svc did (`stream_error`).
 */
async function refusalOf(res: Response): Promise<FatalError> {
  const body = (await res.json().catch(() => null)) as { code?: unknown; message?: unknown } | null;
  const message = typeof body?.message === 'string' ? body.message : `HTTP ${res.status}`;
  if (typeof body?.code === 'string') return new FatalError(message, body.code);
  return new FatalError(message, CODE_OF_STATUS[res.status] ?? (res.status < 500 ? `http_${res.status}` : 'stream_error'));
}

/** How often a token that was just refreshed may be refused, as in useAssistStream. */
const MAX_REFRESH_RETRIES = 3;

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
    /** `settings`: those of the step as the canvas has them, saved or not. svc hides the secrets in them from the model. */
    async (vertexId: string, userPrompt: string, settings?: Record<string, unknown>) => {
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

      // The library snapshots headers once and reuses its private copy on
      // retry, so a token refreshed in onopen would not reach the reconnect.
      // Inject the live token at request time via a custom fetch — same
      // technique as authenticatedFetchEventSource — so the 401-retry carries
      // the fresh Bearer.
      const authedFetch: typeof fetch = (input, init) => {
        const live = useAuthStore.getState().accessToken;
        const merged = new Headers(init?.headers);
        if (live) merged.set('Authorization', `Bearer ${live}`);
        return fetch(input, { ...init, headers: merged });
      };

      const url = `${apiBase}/organizations/${orgId}/flows/${flowId}/component-assist/stream`;

      let refreshRetries = 0;
      /** svc has sent the proposal, an error or `done`. */
      let answered = false;

      try {
        await fetchEventSource(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ vertexId, userPrompt, settings }),
          openWhenHidden: true,
          signal: controller.signal,
          fetch: authedFetch,
          async onopen(res) {
            const contentType = res.headers.get('content-type') ?? '';
            if (res.ok && contentType.startsWith('text/event-stream')) return;
            if (res.status === 401) {
              // Refresh the access token; throw RetriableError so the library
              // reconnects with the fresh Bearer injected by authedFetch.
              // Without this a 401 fell straight through to onerror and surfaced
              // as a terminal STREAM_ERROR with no refresh attempt.
              if (refreshRetries >= MAX_REFRESH_RETRIES) {
                throw new FatalError('auth retry limit exceeded', 'auth_retry_exhausted');
              }
              refreshRetries += 1;
              try {
                await useAuthStore.getState().refreshAccessToken();
              } catch (e) {
                throw new FatalError(e instanceof Error ? e.message : 'token refresh failed', 'auth_refresh_failed');
              }
              throw new RetriableError('auth refreshed, retry');
            }
            // 200 OK with a non-event-stream body means the request hit the SPA
            // shell (proxy misconfig) instead of svc — fatal, not a retry loop.
            if (res.ok) {
              throw new FatalError(`SSE wrong content-type: ${contentType || '(none)'}`);
            }
            throw await refusalOf(res);
          },
          onclose() {
            if (!answered) throw new FatalError('The stream ended before an answer.');
          },
          onmessage(ev) {
            if (!ev.event) return;
            answered ||= ev.event === 'tool-result' || ev.event === 'error' || ev.event === 'done';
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
            // RetriableError (401-after-refresh): let the library
            // back off and reconnect — do NOT surface a terminal STREAM_ERROR
            // and do NOT rethrow (that would stop the stream).
            if (err instanceof RetriableError) return;
            const s = useComponentAssistStore.getState();
            s.setStreaming(false);
            s.setError({
              code: err instanceof FatalError ? err.code : 'STREAM_ERROR',
              message: err instanceof Error ? err.message : 'Stream failed',
            });
            // Re-throwing tells fetchEventSource not to retry (FatalError and
            // genuine transport failures terminate the stream).
            throw err;
          },
        });
      } catch {
        // onerror has put it on the screen.
      } finally {
        // Only clear the store's controller if it's still ours — a newer
        // consume() may have already replaced it.
        const current = useComponentAssistStore.getState().abortController;
        if (current === controller) {
          // web-17-F2: clear streaming here so a server close without a 'done'
          // event (e.g. proxy drops the trailing frame) still settles the UI
          // rather than leaving the 'Thinking…' indicator stuck forever.
          useComponentAssistStore.getState().setStreaming(false);
          useComponentAssistStore.getState().setAbortController(null);
        }
      }
    },
    [orgId, flowId],
  );
}
