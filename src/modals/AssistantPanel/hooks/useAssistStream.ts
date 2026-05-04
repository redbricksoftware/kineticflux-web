import { useCallback, useRef } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { messagesUrl } from '../../../api/assist';
import { useAssistantStore } from '../../../stores/assistantStore';
import {
  AssistMessageRoleENUM,
  type AssistStreamEvent,
  type AssistMessageDTO,
  type AssistMessageBlock,
  type AssistFormSubmissionValues,
} from '../../../api/assist/types';
import { useAuthStore } from '@/auth/authStore';

class RetriableError extends Error {}
class FatalError extends Error {}

/**
 * SSE consumer for /assist/messages. Mirrors the `useRunEvents.ts` pattern:
 * uses `fetchEventSource` (POST + auth-header capable, unlike native EventSource)
 * and reads from `useAssistantStore.getState()` inside `consume` to avoid
 * subscription-driven rerenders during the high-frequency event stream.
 *
 * Composer disable/enable mechanics:
 *  - `form-prompt` sets `streaming.pendingFormCallId` (composer locked).
 *  - `done` whose last block is a `form-prompt` keeps the pending call set.
 *  - `done` otherwise resets `streaming` to null (composer unlocked).
 */
export function useAssistStream(orgId: string, flowId: string) {
  // Tracks the current in-flight stream so a rapid follow-up send / form-submit
  // can abort the previous stream before kicking off a new one. Without this,
  // the older stream's `onmessage` handler keeps mutating the assistant store
  // (text-delta accumulation, block pushes), producing visibly garbled blocks.
  const abortRef = useRef<AbortController | null>(null);

  const consume = useCallback(
    async (body: {
      text?: string;
      formSubmission?: { callId: string; values: AssistFormSubmissionValues };
    }) => {
      // Abort any in-flight stream before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const { appendMessage, setStreaming, addCost } = useAssistantStore.getState();
      let inflight: AssistMessageDTO | null = null;
      const assistantBlocks: AssistMessageBlock[] = [];
      setStreaming({ messageId: '', pendingFormCallId: null });

      // Re-read the token on each (re)connect attempt so a refreshed token is
      // picked up automatically after a 401 retry cycle.
      function buildHeaders(): Record<string, string> {
        const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
        const token = useAuthStore.getState().accessToken;
        if (token) hdrs.Authorization = `Bearer ${token}`;
        return hdrs;
      }

      try {
        await fetchEventSource(messagesUrl(orgId, flowId), {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify(body),
          openWhenHidden: true,
          signal: controller.signal,
          async onopen(res) {
            if (res.ok && res.headers.get('content-type')?.startsWith('text/event-stream')) return;
            if (res.status === 401) {
              // Trigger token refresh; throw RetriableError so the library
              // reconnects with the fresh Authorization header from buildHeaders().
              await useAuthStore.getState().refreshAccessToken();
              throw new RetriableError('auth refreshed, retry');
            }
            if (res.status >= 400 && res.status < 500) {
              throw new FatalError(`SSE rejected: ${res.status}`);
            }
            throw new RetriableError(`SSE non-OK: ${res.status}`);
          },
          onmessage(ev) {
            if (!ev.event || !ev.data) return;
            const event = { type: ev.event, ...JSON.parse(ev.data) } as AssistStreamEvent;
            if (event.type === 'text-delta') {
              if (!inflight) {
                inflight = {
                  id: event.messageId,
                  conversationId: '',
                  organizationId: '',
                  role: AssistMessageRoleENUM.ASSISTANT,
                  blocks: [],
                  inputTokens: null,
                  outputTokens: null,
                  costUsd: null,
                  modelId: null,
                  createdAt: new Date().toISOString(),
                };
                appendMessage(inflight);
              }
              const last = assistantBlocks.at(-1);
              if (last && last.kind === 'text') last.text += event.delta;
              else assistantBlocks.push({ kind: 'text', text: event.delta });
              inflight.blocks = [...assistantBlocks];
            } else if (event.type === 'tool-call') {
              assistantBlocks.push({
                kind: 'tool-call',
                callId: event.callId,
                toolName: event.toolName,
                args: event.args,
              });
              if (inflight) inflight.blocks = [...assistantBlocks];
            } else if (event.type === 'tool-result') {
              assistantBlocks.push({
                kind: 'tool-result',
                callId: event.callId,
                result: event.result,
              });
              if (inflight) inflight.blocks = [...assistantBlocks];
            } else if (event.type === 'form-prompt') {
              assistantBlocks.push({
                kind: 'form-prompt',
                callId: event.callId,
                form: event.form,
              });
              if (inflight) inflight.blocks = [...assistantBlocks];
              setStreaming({
                messageId: inflight?.id ?? '',
                pendingFormCallId: event.callId,
              });
            } else if (event.type === 'form-submission') {
              assistantBlocks.push({
                kind: 'form-submission',
                callId: event.callId,
                values: event.values,
              });
              if (inflight) inflight.blocks = [...assistantBlocks];
            } else if (event.type === 'usage') {
              if (inflight) {
                inflight.inputTokens = event.inputTokens;
                inflight.outputTokens = event.outputTokens;
                inflight.costUsd = event.costUsd;
                inflight.modelId = event.modelId;
                if (event.costUsd) {
                  const n = Number.parseFloat(event.costUsd);
                  if (Number.isFinite(n)) addCost(n);
                }
              }
            } else if (event.type === 'error') {
              assistantBlocks.push({
                kind: 'error',
                code: event.code,
                message: event.message,
              });
              if (inflight) inflight.blocks = [...assistantBlocks];
            } else if (event.type === 'done') {
              const last = assistantBlocks.at(-1);
              const pending = last && last.kind === 'form-prompt' ? last.callId : null;
              setStreaming(
                pending
                  ? { messageId: inflight?.id ?? '', pendingFormCallId: pending }
                  : null,
              );
            }
          },
          onerror(err) {
            // If we aborted ourselves (rapid send / form-submit-during-stream),
            // swallow the error — the new consume() owns state from here on.
            if (controller.signal.aborted) return;
            // FatalError (non-retryable 4xx): stop reconnecting immediately.
            if (err instanceof FatalError) {
              setStreaming(null);
              throw err;
            }
            // RetriableError or transient network error: let the library
            // reconnect after its default backoff; keep streaming state open.
          },
        });
      } catch {
        // FatalError or aborted — drop silently; UI keeps last known state.
      } finally {
        // Only clear the ref if a newer consume() hasn't already replaced us.
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [orgId, flowId],
  );

  const sendUserText = useCallback(
    (text: string) => {
      useAssistantStore.getState().appendMessage({
        id: `local-${Date.now()}`,
        conversationId: '',
        organizationId: '',
        role: AssistMessageRoleENUM.USER,
        blocks: [{ kind: 'text', text }],
        inputTokens: null,
        outputTokens: null,
        costUsd: null,
        modelId: null,
        createdAt: new Date().toISOString(),
      });
      return consume({ text });
    },
    [consume],
  );

  const submitForm = useCallback(
    (callId: string, values: AssistFormSubmissionValues) => {
      return consume({ formSubmission: { callId, values } });
    },
    [consume],
  );

  return { sendUserText, submitForm };
}
