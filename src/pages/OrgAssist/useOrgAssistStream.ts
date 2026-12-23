import { useCallback, useEffect, useRef } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { fetchOrgConversationById, fetchOrgConversations, orgMessagesUrl } from '@/api/orgAssist';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import {
  AssistMessageRoleENUM,
  AssistToolNameENUM,
  type AssistStreamEvent,
  type PanelMessage,
  type PanelBlock,
  type AssistFormSubmissionValues,
  type AssistConfirmationSubmission,
  type ListOrgAssistConversationsResponse,
} from '@/api/assist/types';
import { isStartFlowBuildResult } from './cards/cardTypes';
import { useAuthStore } from '@/auth/authStore';
import { reportError } from '@/lib/reportError';
import { afterLostConnection, CONNECTION_LOST, show } from '@/modals/AssistantPanel/lib/connectionLost';
import { showSaved, untilTurnIsSaved } from '@/modals/AssistantPanel/lib/interruptedTurn';
import { isNotTaken, takeBack } from '@/modals/AssistantPanel/lib/notTaken';

class RetriableError extends Error {}
/**
 * Non-retryable stream failure. `code` is the machine-readable id rendered by
 * `ErrorBlock` (looked up in the `assist` i18n namespace via
 * `humanizeAssistError`); `message` stays a raw English debug string.
 */
class FatalError extends Error {
  constructor(
    message: string,
    readonly code: string = 'stream_fatal',
  ) {
    super(message);
  }
}

/** Why a turn is aborted that the person can still see. */
const STOPPED = 'stopped';

const DEV = import.meta.env.DEV;
function devLog(...args: unknown[]): void {
  if (DEV) console.debug('[org-assist]', ...args);
}

/**
 * SSE consumer for /organizations/:orgId/assist/messages.
 *
 * Mirrors `useAssistStream` but targets `orgAssistStore` instead of
 * `assistantStore`, and uses `orgMessagesUrl(orgId)` instead of
 * `messagesUrl(orgId, flowId)`.
 *
 * We chose the "sibling hook" approach (option b) over parameterizing the
 * flow panel's hook to avoid any risk of regressing the flow panel's
 * `flow-snapshot` / undo / composerAutoSend mechanics. The two surfaces share
 * the event-dispatch pattern but live independently.
 *
 * Note: `flow-snapshot` events do NOT appear on the org surface (there is no
 * canvas to update), so that event type is intentionally omitted.
 */
export function useOrgAssistStream(orgId: string) {
  const abortRef = useRef<AbortController | null>(null);
  /** Finds out what svc has after a lost connection. */
  const reloadRef = useRef<Promise<void>>(Promise.resolve());
  const queryClient = useQueryClient();

  // WEB-PERF-011: navigating away from /assist mid-turn used to unmount
  // without aborting — the SSE stream (openWhenHidden:true) kept running and
  // mutating the global orgAssistStore with no UI attached.
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const consume = useCallback(
    async (body: {
      text?: string;
      formSubmission?: { callId: string; values: AssistFormSubmissionValues | AssistConfirmationSubmission };
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const { appendMessage, updateMessage, setStreaming, addCost } =
        useOrgAssistStore.getState();
      let inflight: PanelMessage | null = null;
      const assistantBlocks: PanelBlock[] = [];
      setStreaming({ messageId: '', pendingFormCallId: null });
      /** The last message that svc sent. */
      let answerId: string | null = null;
      /** svc closed the stream without keeping what was sent. */
      const refusals: FatalError[] = [];
      devLog('consume start', body);

      const ensureInflight = (messageId: string): PanelMessage => {
        if (messageId) answerId = messageId;
        if (inflight) return inflight;
        const msg: PanelMessage = {
          id: messageId || `local-error-${Date.now()}`,
          conversationId: '',
          organizationId: '',
          role: AssistMessageRoleENUM.ASSISTANT,
          blocks: [],
          inputTokens: null,
          outputTokens: null,
          cacheCreationTokens: null,
          cacheReadTokens: null,
          costUsd: null,
          modelId: null,
          createdAt: new Date().toISOString(),
        };
        inflight = msg;
        appendMessage(msg);
        return msg;
      };

      function buildHeaders(): Record<string, string> {
        const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
        const token = useAuthStore.getState().accessToken;
        if (token) hdrs.Authorization = `Bearer ${token}`;
        return hdrs;
      }

      // WEB-BUG-007: identical defect to useAssistStream — fetch-event-source
      // snapshots `headers` once and reuses it on every reconnect, so a 401
      // ->refresh->retry cycle replayed the ORIGINAL stale Bearer forever.
      // Inject the live token at request time via a custom fetch instead.
      const authedFetch: typeof fetch = (input, init) => {
        const live = useAuthStore.getState().accessToken;
        const merged = new Headers(init?.headers);
        if (live) merged.set('Authorization', `Bearer ${live}`);
        return fetch(input, { ...init, headers: merged });
      };

      const load = (id: string) =>
        queryClient.fetchQuery({
          queryKey: ['org-assist-conversation', orgId, id],
          queryFn: () => fetchOrgConversationById(orgId, id),
          staleTime: 0,
        });
      const listed = queryClient.getQueryData<InfiniteData<ListOrgAssistConversationsResponse>>(['org-assist-conversations', orgId]);
      const known = listed && new Set(listed.pages.flatMap((p) => p.items.map((c) => c.id)));
      /**
       * The conversation that svc made for this turn, when the frame that names it
       * was lost: one that was not there before and begins with the same words.
       */
      const findNewChat = async (text: string) => {
        if (!known) return undefined;
        const { items } = await fetchOrgConversations(orgId);
        for (const { id } of items.filter((c) => !known.has(c.id))) {
          const chat = await load(id);
          if (chat.messages[0]?.blocks.some((b) => b.kind === 'text' && b.text === text)) return chat;
        }
        return undefined;
      };

      /** Shows what svc has saved of a turn that was stopped, or whose connection was lost (web-912-02). */
      const followInterruptedTurn = (firstMs: number, onSaved: Parameters<typeof untilTurnIsSaved>[0]['onSaved']) => {
        const { conversationId, messages: shown } = useOrgAssistStore.getState();
        const isShown = () => {
          const st = useOrgAssistStore.getState();
          return st.conversationId === conversationId && st.messages.some((m) => m.id === shown[0]?.id);
        };
        if (conversationId) {
          void untilTurnIsSaved({
            firstMs,
            answerId,
            load: () => load(conversationId),
            isOver: () => abortRef.current !== null || useOrgAssistStore.getState().streaming !== null || !isShown(),
            onSaved,
          });
          return;
        }
        const reload = async () => {
          await new Promise((resolve) => setTimeout(resolve, firstMs));
          const saved = body.text !== undefined && (await findNewChat(body.text));
          // A person who went to another chat, or to an empty one, stays there.
          if (!saved || !isShown()) return;
          if (useOrgAssistStore.getState().streaming) useOrgAssistStore.getState().setConversationId(saved.id); // for the message that waits for this
          else onSaved(saved);
        };
        reloadRef.current = reload().catch((e: unknown) => devLog('could not reload the conversation', e));
      };

      // The turn before may have made a conversation that is not known yet.
      if (!useOrgAssistStore.getState().conversationId) await reloadRef.current;
      if (controller.signal.aborted) return;
      const activeConversationId = useOrgAssistStore.getState().conversationId;
      const outgoing = activeConversationId ? { ...body, conversationId: activeConversationId } : body;

      try {
        await fetchEventSource(orgMessagesUrl(orgId), {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify(outgoing),
          openWhenHidden: true,
          signal: controller.signal,
          fetch: authedFetch,
          async onopen(res) {
            const contentType = res.headers.get('content-type') ?? '';
            devLog('onopen', { status: res.status, contentType });
            if (res.ok && contentType.startsWith('text/event-stream')) return;
            if (res.status === 401) {
              try {
                await useAuthStore.getState().refreshAccessToken();
              } catch (e) {
                // A REJECTED refresh means the session is gone. Unclassified it
                // escaped as a plain Error, which onerror treats as transient —
                // the library then reconnected on its ~1s backoff forever,
                // hammering /auth/refresh_token with the composer locked.
                devLog('token refresh failed during onopen', e);
                throw new FatalError(
                  e instanceof Error ? e.message : 'token refresh failed',
                  'auth_refresh_failed',
                );
              }
              throw new RetriableError('auth refreshed, retry');
            }
            if (res.ok) {
              throw new FatalError(`SSE wrong content-type: ${contentType || '(none)'}`);
            }
            if (res.status >= 400 && res.status < 500) {
              throw new FatalError(`SSE rejected: ${res.status}`);
            }
            // A gateway may answer for svc while svc works on the turn.
            throw new FatalError(`SSE non-OK: ${res.status}`, CONNECTION_LOST);
          },
          onmessage(ev) {
            // What was sent before the end of the turn may still arrive, when another conversation is on the screen.
            if (controller.signal.aborted || !ev.event || !ev.data) return;
            let event: AssistStreamEvent;
            try {
              event = { type: ev.event, ...JSON.parse(ev.data) } as AssistStreamEvent;
            } catch (e) {
              reportError({ id: 'org-assist-stream-parse', boundary: 'stream', error: e, toast: false });
              return;
            }
            devLog('event', event.type, event);
            if (event.type === 'text-delta') {
              const msg = ensureInflight(event.messageId);
              const last = assistantBlocks.at(-1);
              if (last && last.kind === 'text') last.text += event.delta;
              else assistantBlocks.push({ kind: 'text', text: event.delta });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
            } else if (event.type === 'tool-call') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'tool-call',
                callId: event.callId,
                toolName: event.toolName,
                args: event.args,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
            } else if (event.type === 'tool-result') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'tool-result',
                callId: event.callId,
                result: event.result,
                // WEB-QUAL-005: without this, the shared ToolGroup's
                // toolResultFailed() (which gates purely on
                // resultBlock?.isError===true) never sees a failure — org-level
                // failed tool calls rendered as if they'd succeeded.
                isError: event.isError,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              // Auto-build handoff: when the org assistant kicks off a flow
              // build, stash the result so OrgAssistPage can navigate into the
              // canvas builder seeded with the prompt once this turn finishes.
              // Match the originating tool-call by callId (the result frame
              // carries no toolName).
              const originatingCall = assistantBlocks.find(
                (b): b is Extract<PanelBlock, { kind: 'tool-call' }> =>
                  b.kind === 'tool-call' && b.callId === event.callId,
              );
              if (
                originatingCall?.toolName === AssistToolNameENUM.START_FLOW_BUILD &&
                isStartFlowBuildResult(event.result)
              ) {
                useOrgAssistStore.getState().setPendingBuild({
                  flowId: event.result.flowId,
                  name: event.result.name,
                  seedPrompt: event.result.seedPrompt,
                });
              }
            } else if (event.type === 'form-prompt') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'form-prompt',
                callId: event.callId,
                form: event.form,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              setStreaming({ messageId: msg.id, pendingFormCallId: event.callId });
            } else if (event.type === 'confirmation-required') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'confirmation-required',
                callId: event.callId,
                toolName: event.toolName,
                summary: event.summary,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              setStreaming({ messageId: msg.id, pendingFormCallId: event.callId });
            } else if (event.type === 'form-submission') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'form-submission',
                callId: event.callId,
                values: event.values,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
            } else if (event.type === 'usage') {
              if (inflight) {
                updateMessage(inflight.id, {
                  inputTokens: event.inputTokens,
                  outputTokens: event.outputTokens,
                  // 1-2: same omission as useAssistStream — the usage frame
                  // carries cache tokens and PanelMessage has both fields, so
                  // persist them instead of dropping them on the floor.
                  cacheCreationTokens: event.cacheCreationTokens,
                  cacheReadTokens: event.cacheReadTokens,
                  costUsd: event.costUsd,
                  modelId: event.modelId,
                });
                if (event.costUsd) {
                  const n = Number.parseFloat(event.costUsd);
                  if (Number.isFinite(n)) addCost(n);
                }
              }
            } else if (event.type === 'error') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'error',
                code: event.code,
                message: event.message,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              if (isNotTaken(event)) refusals.push(new FatalError(event.message, event.code));
            } else if (event.type === 'warning') {
              // Non-fatal advisory — the turn keeps going, so `streaming` stays
              // as-is. Same class as the flow panel's handler; without it the
              // frame was silently dropped.
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'warning',
                code: event.code,
                message: event.message,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
            } else if (event.type === 'conversation-meta') {
              // Lazy create: claim the server-assigned conversation id so the
              // page can navigate to /assist/:id and later sends append to it.
              const st = useOrgAssistStore.getState();
              if (st.conversationId !== event.conversationId) {
                st.setConversationId(event.conversationId);
                void queryClient.invalidateQueries({ queryKey: ['org-assist-conversations', orgId] });
              }
            } else if (event.type === 'conversation-title') {
              queryClient.setQueryData<InfiniteData<ListOrgAssistConversationsResponse>>(
                ['org-assist-conversations', orgId],
                (data) =>
                  data && {
                    ...data,
                    pages: data.pages.map((p) => ({
                      ...p,
                      items: p.items.map((it) => (it.id === event.conversationId ? { ...it, title: event.title } : it)),
                    })),
                  },
              );
            } else if (event.type === 'done') {
              const last = assistantBlocks.at(-1);
              const pending =
                last && (last.kind === 'form-prompt' || last.kind === 'confirmation-required')
                  ? last.callId
                  : null;
              setStreaming(
                pending
                  ? { messageId: inflight?.id ?? '', pendingFormCallId: pending }
                  : null,
              );
            }
          },
          onclose() {
            devLog('stream closed by server');
          },
          onerror(err) {
            if (controller.signal.aborted) return;
            devLog('stream onerror', err);
            // Only a turn that svc refused for an expired token is sent again. After any
            // other failure svc may have taken it: a second time could store the message
            // twice or start a second production run (web-026-01, web-051-02).
            if (err instanceof RetriableError) return;
            const fatal =
              err instanceof FatalError
                ? err
                : new FatalError(err instanceof Error ? err.message : String(err), CONNECTION_LOST);
            if (DEV) console.error('[org-assist] fatal stream error', fatal);
            const msg = ensureInflight('');
            assistantBlocks.push({
              kind: 'error',
              code: fatal.code,
              message: fatal.message,
            });
            updateMessage(msg.id, { blocks: [...assistantBlocks] });
            setStreaming(null);
            throw fatal;
          },
        });
        devLog('consume completed');
        if (controller.signal.aborted) {
          if (controller.signal.reason === STOPPED) followInterruptedTurn(1000, (saved) => showSaved(saved, useOrgAssistStore.getState()));
          return;
        }
        const [refusal] = refusals;
        if (refusal) {
          if (body.text !== undefined) takeBack(body.text, useOrgAssistStore);
          throw refusal;
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (DEV) console.error('[org-assist] consume threw', err);
        if (err instanceof FatalError && err.code === CONNECTION_LOST) {
          const { messages: shown } = useOrgAssistStore.getState();
          followInterruptedTurn(2000, (saved) => show(afterLostConnection(saved, err.message, { text: body.text, shown }), useOrgAssistStore.getState()));
        }
        // Already shown as an error block. Whoever awaits submitForm unlocks its buttons.
        throw err;
      } finally {
        // Only the CURRENT stream may reset `streaming`. `fetchEventSource`
        // resolves on external abort, so an aborted predecessor reaches this
        // block a microtask AFTER its successor claimed `streaming`; clearing
        // unconditionally unlocked the composer and hid Stop mid-stream.
        const isCurrent = abortRef.current === controller;
        if (isCurrent) {
          const cur = useOrgAssistStore.getState().streaming;
          if (cur && !cur.pendingFormCallId) setStreaming(null);
          abortRef.current = null;
        }
        void queryClient.invalidateQueries({ queryKey: ['org-assist-conversations', orgId] });
      }
    },
    [orgId, queryClient],
  );

  const sendUserText = useCallback(
    (text: string) => {
      useOrgAssistStore.getState().appendMessage({
        id: `local-${Date.now()}`,
        conversationId: '',
        organizationId: '',
        role: AssistMessageRoleENUM.USER,
        blocks: [{ kind: 'text', text }],
        inputTokens: null,
        outputTokens: null,
        cacheCreationTokens: null,
        cacheReadTokens: null,
        costUsd: null,
        modelId: null,
        createdAt: new Date().toISOString(),
      });
      return consume({ text }).catch((err) => {
        devLog('sendUserText: fatal stream error (already shown as an error block)', err);
      });
    },
    [consume],
  );

  const submitForm = useCallback(
    (callId: string, values: AssistFormSubmissionValues | AssistConfirmationSubmission) => {
      return consume({ formSubmission: { callId, values } });
    },
    [consume],
  );

  const abort = useCallback(() => {
    abortRef.current?.abort(STOPPED);
    useOrgAssistStore.getState().setStreaming(null);
  }, []);

  /** Ends the turn of a conversation that is no longer shown. Nothing of it may reach the next one (web-051-03). */
  const leave = useCallback(() => {
    abortRef.current?.abort();
    useOrgAssistStore.getState().setStreaming(null);
    useOrgAssistStore.getState().clearPendingBuild();
  }, []);

  return { sendUserText, submitForm, abort, leave };
}
