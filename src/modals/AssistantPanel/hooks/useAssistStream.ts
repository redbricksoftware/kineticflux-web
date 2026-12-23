import { useCallback, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { fetchConversation, messagesUrl } from '../../../api/assist';
import { useAssistantStore } from '../../../stores/assistantStore';
import {
  assistStreamKey,
  clearStreamController,
  getStreamController,
  hasStreamMounts,
  releaseStreamMount,
  retainStreamMount,
  setStreamController,
  setTurnBeingSaved,
} from './assistStreamRegistry';
import {
  AssistMessageRoleENUM,
  AssistToolNameENUM,
  type AssistStreamEvent,
  type PanelMessage,
  type PanelBlock,
  type AssistFormSubmissionValues,
  type AssistConfirmationSubmission,
} from '../../../api/assist/types';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { useAuthStore } from '@/auth/authStore';
import { reportError } from '@/lib/reportError';
import { ASSIST_MESSAGE_MAX_TEXT_LENGTH } from '@/lib/assistMessageLimits';
import { afterLostConnection, CONNECTION_LOST, show } from '../lib/connectionLost';
import { showSaved, untilTurnIsSaved } from '../lib/interruptedTurn';
import { FLOW_CHANGED_MEANWHILE } from '../lib/unsavedChanges';
import { isNotTaken, takeBack, TURN_TAKEN_OVER } from '../lib/notTaken';
import { getFlow } from '@/api/flows';
import { flowQueryKey } from '@/api/flows/useFlow';
import { resolveFlowGraph } from '@/pages/FlowsCanvasPage/useCanvasVersionSeed';

class RetriableError extends Error {}
/**
 * Non-retryable stream failure. `code` is the machine-readable id rendered by
 * `ErrorBlock` (it is looked up in the `assist` i18n namespace via
 * `humanizeAssistError`); `message` stays a raw English debug string shown on
 * the secondary line, matching the rest of the error taxonomy.
 */
class FatalError extends Error {
  constructor(
    message: string,
    readonly code: string = 'stream_fatal',
  ) {
    super(message);
  }
}

const DEV = import.meta.env.DEV;
function devLog(...args: unknown[]): void {
  if (DEV) console.debug('[assist]', ...args);
}

/**
 * 1-1 cycle-breaker cap. `@microsoft/fetch-event-source` has NO max-attempt
 * counter: on a 401 we refresh the token and throw RetriableError so it
 * reconnects (~1×/s). If the server keeps 401ing while refresh keeps SUCCEEDING
 * (a token/server inconsistency), that is an unbounded loop hammering
 * /auth/refresh_token with the composer locked. After this many CONSECUTIVE
 * refresh-then-still-401 cycles we fail closed (FatalError → the library stops).
 * The counter resets on any healthy open / stream progress, so a legitimate
 * single refresh-then-succeed never trips it.
 */
const MAX_REFRESH_RETRIES = 3;

/** The flow was not saved, but the turn goes on, and a form in it still waits for its answer. */
const SAID_ON_THE_WAY = new Set([FLOW_CHANGED_MEANWHILE, 'flow_persist_failed']);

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
  //
  // The controller lives in a module-level registry keyed by (orgId, flowId),
  // NOT in a ref: Composer, FormPromptBlock and ConfirmationBlock each
  // instantiate this hook separately, and a per-instance ref left every
  // instance blind to the others' streams (see assistStreamRegistry.ts).
  const streamKey = useMemo(() => assistStreamKey(orgId, flowId), [orgId, flowId]);
  const queryClient = useQueryClient();

  // WEB-PERF-003: closing the panel (Header X -> store.close() -> layoutMode
  // 'closed' -> AssistantPanel returns null) unmounts Composer without
  // aborting the controller — the SSE stream (openWhenHidden:true) kept
  // running and mutating the global assistantStore with no UI attached.
  //
  // BUG-QA-1/A1: the abort must be DEFERRED, not synchronous. React StrictMode
  // (main.tsx) runs setup -> cleanup -> setup synchronously on mount. Every
  // mount-time auto-send in the Composer (pendingSeedPrompt, composerAutoSend,
  // pendingComposerDraft) fires during the FIRST setup, so a synchronous
  // cleanup abort killed the turn microseconds after dispatch — svc never ran
  // it, and the second setup found the one-shot flag already drained, so
  // nothing retried. `@microsoft/fetch-event-source` RESOLVES on external
  // abort, which is why this failed completely silently.
  //
  // Deferring to a macrotask lets the synchronous remount re-register first;
  // the abort then no-ops. A REAL close (panel X, navigation) leaves the mount
  // count at zero past the macrotask, so the stream is still aborted and
  // WEB-PERF-003 holds. The controller is captured at CLEANUP time so a stream
  // started after a remount can never be aborted by a stale cleanup.
  //
  // The mount count is per (orgId, flowId) across ALL hook instances, not
  // per-instance: with a shared controller, a single FormPromptBlock leaving
  // the thread must not kill a turn the still-mounted Composer is watching.
  //
  // The timer is never cancelled: whether anything is still mounted for ITS key is
  // decided when it fires. Cancelling it at the next setup also spared the stream of
  // the flow that was just left for another one (web-026-02).
  useEffect(() => {
    retainStreamMount(streamKey);
    return () => {
      releaseStreamMount(streamKey);
      const controller = getStreamController(streamKey);
      setTimeout(() => {
        if (!hasStreamMounts(streamKey)) controller?.abort();
      }, 0);
    };
  }, [streamKey]);

  const consume = useCallback(
    async (body: {
      text?: string;
      formSubmission?: { callId: string; values: AssistFormSubmissionValues | AssistConfirmationSubmission };
    }) => {
      // Abort any in-flight stream before starting a new one — including one
      // opened by a DIFFERENT hook instance for this same flow.
      getStreamController(streamKey)?.abort();
      const controller = new AbortController();
      setStreamController(streamKey, controller);

      const { appendMessage, updateMessage, setStreaming, addCost, setLatestFlowSnapshot } = useAssistantStore.getState();
      let inflight: PanelMessage | null = null;
      let assistantBlocks: PanelBlock[] = [];
      // 1-1: consecutive "401 → refresh SUCCEEDED → still-401" cycles. Persisted
      // across reconnects because this closure is reused by the library; reset
      // to 0 on any healthy open or stream progress (see onopen / onmessage).
      let consecutiveRefreshRetries = 0;
      /** The canvas shows changes that svc did not save. */
      let showsUnsaved = false;
      /** An error ended the turn: no `done` has to follow. */
      let failed = false;
      /** The usage of an answer without content comes before the message. */
      let usageAhead: Extract<AssistStreamEvent, { type: 'usage' }> | null = null;
      /** The last message that svc sent, and whether a tool may have changed the flow. */
      let answerId: string | null = null;
      let toolsRan = false;
      setStreaming({ messageId: '', pendingFormCallId: null });
      /** svc closed the stream without keeping what was sent. */
      const refusals: FatalError[] = [];
      // The store belongs to the flow on screen. A stream that outlives a switch to
      // another flow for a moment must not touch it (web-026-02).
      const isOnScreen = () => (useAssistantStore.getState().flowId ?? flowId) === flowId;
      devLog('consume start', body);

      // Lazily allocates the inflight assistant message and appends it to the
      // store. Used by both `text-delta` (first delta of a normal turn) and
      // `error` (terminal errors that fire before any delta — without this,
      // the error block would be pushed to a local array and never rendered).
      //
      // A single stream can carry MORE THAN ONE server message: a resumed turn
      // emits a TOOL `form-submission` echo message BEFORE the assistant message.
      // Each server message MUST keep its own real id, because the web keys
      // per-block actions off it (e.g. the secret-from-form POST from a
      // FormPromptBlock). So we start a fresh message whenever the server switches
      // to a different, non-empty messageId — and reuse the current one when the
      // id is unchanged or the event carries no messageId (a lazily-allocated
      // error/onerror block). Collapsing the two messages into the first id made
      // the credential form-prompt inherit the echo's id and 404 on submit.
      const ensureInflight = (messageId: string): PanelMessage => {
        if (messageId) answerId = messageId;
        const targetId = messageId || inflight?.id || `local-error-${Date.now()}`;
        if (inflight && inflight.id === targetId) return inflight;
        const msg: PanelMessage = {
          id: targetId,
          conversationId: '',
          organizationId: '',
          role: AssistMessageRoleENUM.ASSISTANT,
          blocks: [],
          inputTokens: usageAhead?.inputTokens ?? null,
          outputTokens: usageAhead?.outputTokens ?? null,
          cacheCreationTokens: usageAhead?.cacheCreationTokens ?? null,
          cacheReadTokens: usageAhead?.cacheReadTokens ?? null,
          costUsd: usageAhead?.costUsd ?? null,
          modelId: usageAhead?.modelId ?? null,
          createdAt: new Date().toISOString(),
        };
        usageAhead = null;
        inflight = msg;
        assistantBlocks = [];
        appendMessage(msg);
        return msg;
      };

      // WEB-BUG-005: @microsoft/fetch-event-source snapshots the `headers`
      // object ONCE (Object.assign({}, inputHeaders)) and reuses its private
      // copy on every reconnect — it is only ever read at the initial
      // fetchEventSource(...) call below. On a 401, onopen refreshed the token
      // but the reconnect still carried the ORIGINAL (now-expired)
      // Authorization header, looping 401->refresh->retry-with-stale-token
      // forever. So Authorization deliberately does NOT go in here — it is
      // injected per request by `authedFetch` instead. Putting it back would
      // reintroduce a stale-credential path: after a logout clears the token,
      // authedFetch leaves the header alone and the snapshot would replay the
      // dead Bearer on every reconnect.
      const staticHeaders: Record<string, string> = { 'Content-Type': 'application/json' };

      // Injects the LIVE token at request time — same technique as
      // useComponentAssistStream / authenticatedFetchEventSource — so the
      // 401-retry actually carries the freshly-refreshed Bearer.
      const authedFetch: typeof fetch = (input, init) => {
        const live = useAuthStore.getState().accessToken;
        const merged = new Headers(init?.headers);
        if (live) merged.set('Authorization', `Bearer ${live}`);
        return fetch(input, { ...init, headers: merged });
      };

      const loadConversation = () =>
        queryClient.fetchQuery({
          queryKey: ['assist-conversation', orgId, flowId],
          queryFn: () => fetchConversation(orgId, flowId),
          staleTime: 0,
        });
      /** The canvas shows the steps of the assistant before they are saved. */
      const showSavedFlow = async () => {
        const flow = await queryClient.fetchQuery({ queryKey: flowQueryKey(orgId, flowId), queryFn: () => getFlow(orgId, flowId), staleTime: 0 });
        const graph = resolveFlowGraph(flow);
        if (graph && isOnScreen() && getStreamController(streamKey) === null) setLatestFlowSnapshot(graph);
      };
      /**
       * After Stop or a lost connection svc saves what the turn did until then, and
       * nobody tells this browser when it has (web-912-01, web-912-02).
       */
      const followInterruptedTurn = (firstMs: number, onSaved: Parameters<typeof untilTurnIsSaved>[0]['onSaved']) => {
        const saved = untilTurnIsSaved({
          firstMs,
          answerId,
          load: loadConversation,
          isOver: () => {
            const { flowId: shown, streaming } = useAssistantStore.getState();
            return shown !== flowId || streaming !== null || getStreamController(streamKey) !== null;
          },
          onSaved,
        })
          .then((isSaved) => (isSaved && toolsRan ? showSavedFlow() : undefined))
          .catch((e: unknown) => devLog('could not reload after an interrupted turn', e));
        if (toolsRan) setTurnBeingSaved(streamKey, saved);
      };

      try {
        await fetchEventSource(messagesUrl(orgId, flowId), {
          method: 'POST',
          headers: staticHeaders,
          body: JSON.stringify(body),
          openWhenHidden: true,
          signal: controller.signal,
          fetch: authedFetch,
          async onopen(res) {
            const contentType = res.headers.get('content-type') ?? '';
            devLog('onopen', { status: res.status, contentType });
            if (res.ok && contentType.startsWith('text/event-stream')) {
              // Healthy stream — reset the 1-1 refresh cycle-breaker.
              consecutiveRefreshRetries = 0;
              return;
            }
            if (res.status === 401) {
              // 1-1: fail closed if refresh keeps succeeding yet the server keeps
              // 401ing — an otherwise-unbounded reconnect loop. Short-circuit
              // BEFORE refreshing so we don't spend another /auth/refresh_token.
              if (consecutiveRefreshRetries >= MAX_REFRESH_RETRIES) {
                devLog('exceeded consecutive 401-after-refresh cap; failing closed');
                throw new FatalError('auth retry limit exceeded', 'auth_retry_exhausted');
              }
              // Refresh, then throw RetriableError so the library reconnects —
              // `authedFetch` reads the freshly-rotated token at request time.
              try {
                await useAuthStore.getState().refreshAccessToken();
              } catch (e) {
                // A REJECTED refresh means the session is gone (expired or
                // revoked refresh cookie). Left unclassified this escaped as a
                // plain Error, which onerror treats as transient — the library
                // then reconnected on its ~1s backoff forever, hammering
                // /auth/refresh_token with the composer locked. Fail closed.
                devLog('token refresh failed during onopen', e);
                throw new FatalError(
                  e instanceof Error ? e.message : 'token refresh failed',
                  'auth_refresh_failed',
                );
              }
              // Count this refresh-then-retry cycle toward the 1-1 cap.
              consecutiveRefreshRetries += 1;
              throw new RetriableError('auth refreshed, retry');
            }
            // 200 OK with a non-event-stream content type means our request
            // hit the SPA shell (proxy misconfig) instead of svc — treat as
            // fatal so we surface it instead of silently retrying forever.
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
            if (!ev.event || !ev.data || !isOnScreen()) return;
            // A single malformed frame must not throw out of onmessage — the
            // library would treat it as a stream error and could resend the
            // turn. Report it (no toast — one bad frame isn't user-actionable)
            // and skip just that frame, mirroring useRunEvents.
            let event: AssistStreamEvent;
            try {
              event = { type: ev.event, ...JSON.parse(ev.data) } as AssistStreamEvent;
            } catch (e) {
              reportError({ id: 'assist-stream-parse', boundary: 'stream', error: e, toast: false });
              return;
            }
            devLog('event', event.type, event);
            // Any real frame proves the stream is healthy — reset the 1-1
            // refresh cycle-breaker (a mid-stream drop then 401 is a fresh
            // situation, not a tight loop).
            consecutiveRefreshRetries = 0;
            // Per-event mutations route through `updateMessage` so the store
            // produces a new `messages` array reference each time —
            // mutating `inflight.blocks` in place doesn't re-render because
            // the Zustand selector compares by reference (Object.is).
            if (event.type === 'text-delta') {
              const msg = ensureInflight(event.messageId);
              const last = assistantBlocks.at(-1);
              if (last && last.kind === 'text') last.text += event.delta;
              else assistantBlocks.push({ kind: 'text', text: event.delta });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
            } else if (event.type === 'tool-call') {
              // Lazy-allocate so tool-only turns (agent kept calling tools and
              // never emitted final text, e.g. hit MAX_DISPATCH_LOOPS) still
              // produce a visible assistant message — previously the blocks
              // were dropped silently.
              toolsRan = true;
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
                isError: event.isError,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              // A create_connector_instance result means a new connection now exists
              // server-side. Invalidate the connector-instances cache so the NEXT
              // connectorInstance picker form shows it immediately — otherwise the 30s
              // React Query staleTime hides it (the original bug: the second component's
              // dropdown was empty right after the first created its connection).
              const callBlock = assistantBlocks.find((b): b is Extract<PanelBlock, { kind: 'tool-call' }> => b.kind === 'tool-call' && b.callId === event.callId);
              if (callBlock?.toolName === AssistToolNameENUM.CREATE_CONNECTOR_INSTANCE) {
                void queryClient.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
              }
            } else if (event.type === 'flow-snapshot') {
              // Server pushed the working flow graph after a successful
              // mutation tool. Stash it on the store; the canvas observes and
              // applies via setNodes/setEdges so the user sees per-tool
              // updates without waiting for the end-of-turn refetch.
              setLatestFlowSnapshot(event.graph);
            } else if (event.type === 'form-prompt') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'form-prompt',
                callId: event.callId,
                form: event.form,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              setStreaming({
                messageId: msg.id,
                pendingFormCallId: event.callId,
              });
            } else if (event.type === 'confirmation-required') {
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'confirmation-required',
                callId: event.callId,
                toolName: event.toolName,
                summary: event.summary,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              // Lock the composer until the user confirms or cancels,
              // mirroring the form-prompt pending-call mechanic.
              setStreaming({
                messageId: msg.id,
                pendingFormCallId: event.callId,
              });
            } else if (event.type === 'trigger-secret') {
              // Reveal-once: keep the plaintext in the in-memory block only
              // (never persisted by web). On reload the server sends the
              // plaintext-free `trigger-secret-delivered` block instead.
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'trigger-secret',
                vertexId: event.vertexId,
                componentId: event.componentId,
                signingSecret: event.signingSecret,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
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
                  // 1-2: the usage frame carries cache tokens too, and
                  // PanelMessage has both fields — persist them, not just
                  // input/output (previously dropped on the floor).
                  cacheCreationTokens: event.cacheCreationTokens,
                  cacheReadTokens: event.cacheReadTokens,
                  costUsd: event.costUsd,
                  modelId: event.modelId,
                });
              } else {
                usageAhead = event;
              }
              if (event.costUsd) {
                const n = Number.parseFloat(event.costUsd);
                if (Number.isFinite(n)) addCost(n);
              }
            } else if (event.type === 'error') {
              // Lazy-allocate so terminal errors (fired before any text-delta)
              // get rendered. Without this the error block was pushed to a
              // local array and silently dropped from the UI.
              const msg = ensureInflight(event.messageId);
              // Every later save of the turn is refused too. The last one names all that was not saved.
              if (event.code === FLOW_CHANGED_MEANWHILE) assistantBlocks = assistantBlocks.filter((b) => b.kind !== 'error' || b.code !== FLOW_CHANGED_MEANWHILE);
              assistantBlocks.push({
                kind: 'error',
                code: event.code,
                message: event.message,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
              if (isNotTaken(event)) refusals.push(new FatalError(event.message, event.code));
              if (event.code === TURN_TAKEN_OVER || event.code === FLOW_CHANGED_MEANWHILE) showsUnsaved = true;
              if (!SAID_ON_THE_WAY.has(event.code)) failed = true;
            } else if (event.type === 'warning') {
              // Non-fatal advisory — the turn keeps going, so `streaming` is
              // deliberately untouched. `warning` has no persisted counterpart
              // in shared-dto's block union (it lives on PanelBlock), so a
              // reloaded conversation simply won't show it.
              const msg = ensureInflight(event.messageId);
              assistantBlocks.push({
                kind: 'warning',
                code: event.code,
                message: event.message,
              });
              updateMessage(msg.id, { blocks: [...assistantBlocks] });
            } else if (event.type === 'done') {
              failed = false;
              const last = assistantBlocks.findLast((b) => b.kind !== 'error' || !SAID_ON_THE_WAY.has(b.code));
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
            // The server end()'d the stream (normal completion via `done`,
            // or after the controller's catch emitted an error and closed).
            // Without an explicit onclose handler the library auto-reconnects,
            // which would resend the user's turn indefinitely on a hard error.
            devLog('stream closed by server');
          },
          onerror(err) {
            // If we aborted ourselves (rapid send / form-submit-during-stream),
            // swallow the error — the new consume() owns state from here on.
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
            if (DEV) console.error('[assist] fatal stream error', fatal);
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
          // Stopped, or the panel was closed; not replaced by the next message.
          if (getStreamController(streamKey) === controller) followInterruptedTurn(1000, (saved) => showSaved(saved, useAssistantStore.getState()));
          return;
        }
        if (!isOnScreen()) return;
        const [refusal] = refusals;
        if (refusal) {
          if (body.text !== undefined) takeBack(body.text, useAssistantStore);
          throw refusal;
        }
        if (showsUnsaved) void showSavedFlow().catch((e: unknown) => devLog('could not reload the flow', e));
      } catch (err) {
        // 1-3: a SELF-ABORT (rapid send / form submit / Stop / unmount) RESOLVES
        // the stream and never reaches here — anything that does is a genuine
        // fatal/terminal failure (a FatalError rethrown by onerror, incl. the
        // 1-1 refresh cap). It is already rendered as an error block by onerror;
        // RETHROW it so callers awaiting submitForm — FormPromptBlock's catch,
        // which resets its spinner — can react. `submitForm` therefore REJECTS
        // on fatal; `sendUserText` swallows it (its fire-and-forget callers
        // don't act on the error). A 401
        // that was cured by a refresh never lands here.
        if (controller.signal.aborted) return;
        if (DEV) console.error('[assist] consume threw', err);
        if (err instanceof FatalError && err.code === CONNECTION_LOST) {
          const shown = useAssistantStore.getState().messages;
          followInterruptedTurn(2000, (saved) => show(afterLostConnection(saved, err.message, { text: body.text, shown }), useAssistantStore.getState()));
        }
        throw err;
      } finally {
        // Reset streaming state when the stream terminates — without this, a
        // terminal error leaves `streaming` non-null forever and the UI shows
        // stale "connecting" state on subsequent turns.
        //
        // Only the CURRENT stream may do so. `fetchEventSource` resolves on
        // external abort, so an aborted predecessor reaches this block a
        // microtask AFTER its successor has already claimed `streaming`;
        // clearing unconditionally unlocked the composer and hid the Stop
        // button while the successor was still running.
        const isCurrent = getStreamController(streamKey) === controller;
        if (isCurrent && isOnScreen()) {
          const cur = useAssistantStore.getState().streaming;
          if (cur && (!cur.pendingFormCallId || failed)) setStreaming(null);
        }
        clearStreamController(streamKey, controller);
      }
    },
    [orgId, flowId, queryClient, streamKey],
  );

  const sendUserText = useCallback(
    (text: string) => {
      // Hard guard at the single send choke point: svc rejects text longer than
      // ASSIST_MESSAGE_MAX_TEXT_LENGTH with a 400 that the SSE layer would surface
      // as an opaque `stream_fatal: SSE rejected: 400`. Surface a clear error and
      // do NOT send. The composer blocks this proactively; this covers the
      // direct-send paths that bypass it — the auto-send drain of the composer
      // draft and the start_flow_build seed.
      if (text.length > ASSIST_MESSAGE_MAX_TEXT_LENGTH) {
        useAssistantStore.getState().appendMessage({
          id: `local-${Date.now()}`,
          conversationId: '',
          organizationId: '',
          role: AssistMessageRoleENUM.ASSISTANT,
          blocks: [{ kind: 'error', code: 'message_too_long', message: `${text.length} characters; max ${ASSIST_MESSAGE_MAX_TEXT_LENGTH}.` }],
          inputTokens: null,
          outputTokens: null,
          cacheCreationTokens: null,
          cacheReadTokens: null,
          costUsd: null,
          modelId: null,
          createdAt: new Date().toISOString(),
        });
        return Promise.resolve();
      }
      useAssistantStore.getState().appendMessage({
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
      // 1-3: consume() REJECTS on a fatal stream failure. The fire-and-forget
      // send paths (Composer auto-send / seed-prompt drains, Enter-to-send)
      // don't act on that rejection — the failure is already surfaced as an
      // error block in the thread — so swallow it here to keep sendUserText's
      // resolve-always contract and avoid an unhandled rejection. `submitForm`
      // deliberately does NOT swallow: its callers (FormPromptBlock,
      // ConfirmationBlock) reset local UI in their own catch.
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

  // Explicit abort path for the Stop button. The implicit abort at the top of
  // consume() is preserved as defense-in-depth so a rapid follow-up send still
  // cancels its predecessor cleanly.
  const abort = useCallback(() => {
    getStreamController(streamKey)?.abort();
    useAssistantStore.getState().setStreaming(null);
  }, [streamKey]);

  return { sendUserText, submitForm, abort };
}
