import { create } from 'zustand';
import { withWhatIsShown } from './savedMessages';
import type { PanelMessage } from '../api/assist/types';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

export type AssistLayoutMode = 'closed' | 'panel' | 'fullscreen';

interface AssistantStoreState {
  flowId: string | null;
  layoutMode: AssistLayoutMode;
  conversationId: string | null;
  messages: PanelMessage[];
  streaming: { messageId: string; pendingFormCallId: string | null } | null;
  totalCostUsd: number;
  /**
   * Latest flow graph snapshot pushed by svc after a successful mutation tool.
   * The canvas observes this and applies it via setNodes/setEdges so the user
   * sees per-tool changes accumulate without waiting for end-of-turn
   * persistence + useFlow refetch.
   *
   * Cleared on `setActiveFlow` (navigation) so a snapshot from one flow can't
   * leak into another.
   */
  latestFlowSnapshot: FlowGraph | null;
  /** When it came: a flow that was loaded later is newer. */
  latestFlowSnapshotAt: number;
  /**
   * flowRunId of the most recent test run kicked off from the fullscreen
   * Assistant's PipelinePane. Drives `usePipelineRun` → `useRunEvents` SSE.
   * Reset to `null` on flow change and conversation switch so stale run
   * state never leaks between contexts.
   */
  testRunId: string | null;
  /**
   * Controlled draft text for the Composer's input. Written by external
   * affordances (e.g. PipelinePane's "Ask Assist to fix" button) and
   * cleared after the Composer's onSubmit fires.
   */
  composerDraft: string;
  /**
   * When true, the Composer drains `composerDraft` and sends it immediately
   * without the user pressing Enter. Set by the "Fix autonomously" button in
   * VertexInspectorDrawer; reset to false by the Composer after it fires.
   */
  composerAutoSend: boolean;
  /**
   * One-shot build instruction handed off from the org-level Assist when it
   * navigates into this flow's canvas (start_flow_build). The Composer drains
   * it (sends it, then clears) once mounted. Kept SEPARATE from
   * composerDraft/composerAutoSend, and deliberately NOT reset by
   * `setActiveFlow` for its own flow, because the seed is set while navigating INTO the flow —
   * setActiveFlow's flow-change reset (plus React StrictMode's mount
   * run→cleanup→run) would otherwise wipe it before the Composer ever sees it.
   * It names its flow, and arriving at another one drops it: the Composer of that
   * flow would send it there (web-061-01).
   */
  pendingSeedPrompt: { flowId: string; text: string } | null;
  /**
   * Non-auto-send analog of `pendingSeedPrompt` — a one-shot composer-draft
   * handoff from a page OUTSIDE the canvas (e.g. RunInspectPage's Diagnosis
   * panel / "Diagnose with Assist" button, AUTODIAG Task 7 review). Target-
   * scoped to the flow it's destined for (`flowId`), because `setActiveFlow`
   * NEVER touches this field (see below) — the ONLY thing that decides
   * whether it's safe to apply is "does the store's current `flowId` match
   * the destination now."
   *
   * ROUND-3 DESIGN (after two prior mechanisms both proved racy — see git
   * history on this field for the full postmortem): this is CONVERGENT, not
   * consume-once. `setActiveFlow` never drains or clears it (except the
   * stale-mismatch hygiene noted on that method). Composer.tsx owns a
   * re-applying `useEffect`, subscribed to (pendingComposerDraft, flowId,
   * composerDraft), that re-asserts `composerDraft = pending.text` via a raw
   * `useAssistantStore.setState` call (bypassing `setComposerDraft`, which
   * would otherwise immediately clear `pendingComposerDraft` again — see
   * that action) EVERY time it observes `composerDraft !== pending.text`
   * while `pending.flowId === flowId`. Any wipe (React StrictMode's
   * mount→cleanup→mount, a `setActiveFlow` reset, or any other ordering
   * variant) changes `composerDraft`, which re-fires the effect and
   * re-applies the pending text — the loop provably converges because the
   * re-run condition (`composerDraft !== pending.text`) goes false the
   * instant it applies.
   *
   * `pendingComposerDraft` dies only two ways: (1) `setComposerDraft` is
   * called with a value that differs from `pending.text` — covers the
   * user's first keystroke after the handoff lands, the send path's
   * post-submit clear, and any unrelated prefill (e.g.
   * VertexInspectorDrawer's "Ask Assist to fix") overriding it; (2)
   * `setActiveFlow`'s stale-mismatch hygiene, when arriving at a REAL flow
   * that differs from `pending.flowId` (the handoff was for a DIFFERENT
   * flow than the one just opened — drop it rather than let it silently
   * resurface if the user visits its real destination later in the
   * session).
   */
  pendingComposerDraft: { flowId: string; text: string } | null;

  setActiveFlow(flowId: string | null): void;
  open(mode: 'panel' | 'fullscreen'): void;
  close(): void;
  setLayout(mode: AssistLayoutMode): void;
  setConversation(conversationId: string, messages: PanelMessage[]): void;
  appendMessage(m: PanelMessage): void;
  setTestRunId(id: string | null): void;
  /**
   * Sets the Composer's draft text. ALSO clears `pendingComposerDraft`
   * whenever the new value differs from the pending handoff's text — this
   * is what lets a convergent, re-applying drain (composer.tsx) coexist
   * with normal typing: any call that diverges from the pending text (a
   * keystroke, the post-send clear, an unrelated prefill) permanently kills
   * the pending handoff so it can never fight the user again. The drain
   * itself must NOT go through this action (it uses a raw `setState` call)
   * or it would immediately clear the very value it just applied.
   */
  setComposerDraft(s: string): void;
  setComposerAutoSend(v: boolean): void;
  setPendingSeedPrompt(v: { flowId: string; text: string } | null): void;
  /** `flowId` is the flow the caller is about to navigate to (or already on). */
  setPendingComposerDraft(flowId: string, text: string): void;
  /**
   * Patch a stored message by id and produce a new `messages` array so
   * subscribers re-render. SSE handlers must use this for per-event updates
   * (text-delta accumulation, tool blocks, usage). Direct in-place mutation
   * of `messages[i]` does NOT trigger re-renders because the selector
   * `(s) => s.messages` compares by reference.
   */
  updateMessage(messageId: string, patch: Partial<PanelMessage>): void;
  setStreaming(s: AssistantStoreState['streaming']): void;
  addCost(usd: number): void;
  setLatestFlowSnapshot(graph: FlowGraph | null): void;
}

export const useAssistantStore = create<AssistantStoreState>((set, get) => ({
  flowId: null,
  layoutMode: 'closed',
  conversationId: null,
  messages: [],
  streaming: null,
  totalCostUsd: 0,
  latestFlowSnapshot: null,
  latestFlowSnapshotAt: 0,
  testRunId: null,
  composerDraft: '',
  composerAutoSend: false,
  pendingSeedPrompt: null,
  pendingComposerDraft: null,

  setActiveFlow(flowId) {
    if (flowId === get().flowId) return;
    const pending = get().pendingComposerDraft;
    const seed = get().pendingSeedPrompt;
    set({
      flowId,
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      latestFlowSnapshot: null,
      testRunId: null,
      composerDraft: '',
      // web-36-F3: reset composerAutoSend for symmetry with composerDraft — an
      // auto-send latch must not carry across a flow navigation.
      composerAutoSend: false,
      // ROUND-3: setActiveFlow NEVER drains pendingComposerDraft (that raced
      // its own reset — see the field's doc comment for the two prior,
      // eventually-racy designs this replaced). Composer.tsx's convergent
      // drain effect is the ONLY thing that ever applies it. The one thing
      // this method still does: drop a pending draft that was destined for a
      // DIFFERENT, real flow than the one we're now arriving at (stale
      // handoff hygiene) — otherwise it would sit silently and could
      // resurface if the user visits its real destination later in the
      // session. A pending draft matching this flowId, or flowId === null
      // (leaving the canvas — not a delivery point, and not evidence of
      // abandonment either), is left completely untouched.
      ...(pending && flowId !== null && pending.flowId !== flowId ? { pendingComposerDraft: null } : {}),
      // The same for the build seed. It is set while navigating INTO its flow, so
      // resetting it for that flow would race the StrictMode mount cycle and wipe
      // it before the Composer has sent it.
      ...(seed && flowId !== null && seed.flowId !== flowId ? { pendingSeedPrompt: null } : {}),
    });
  },
  open(mode) {
    set({ layoutMode: mode });
  },
  close() {
    set({ layoutMode: 'closed' });
  },
  setLayout(mode) {
    set({ layoutMode: mode });
  },
  setConversation(conversationId, messages) {
    const total = messages.reduce((acc, m) => {
      const n = m.costUsd ? Number.parseFloat(m.costUsd) : 0;
      return acc + (Number.isFinite(n) ? n : 0);
    }, 0);
    set((s) => ({
      conversationId,
      messages: withWhatIsShown(s.messages, messages),
      totalCostUsd: total,
      // Loading the same conversation again must not take the test run off the screen.
      testRunId: s.conversationId === conversationId ? s.testRunId : null,
    }));
  },
  appendMessage(m) {
    set((s) => ({
      messages: [...s.messages, m],
      totalCostUsd:
        s.totalCostUsd +
        (() => {
          const n = m.costUsd ? Number.parseFloat(m.costUsd) : 0;
          return Number.isFinite(n) ? n : 0;
        })(),
    }));
  },
  updateMessage(messageId, patch) {
    set((s) => ({
      messages: s.messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m)),
    }));
  },
  setStreaming(s) {
    set({ streaming: s });
  },
  addCost(usd) {
    set((s) => ({ totalCostUsd: s.totalCostUsd + usd }));
  },
  setLatestFlowSnapshot(graph) {
    set({ latestFlowSnapshot: graph, latestFlowSnapshotAt: Date.now() });
  },
  setTestRunId(id) {
    set({ testRunId: id });
  },
  setComposerDraft(s) {
    set((state) => ({
      composerDraft: s,
      // Any divergent write kills the pending handoff for good — see this
      // action's doc comment above. Comparing against the CURRENT state (not
      // a stale closure) matters because this can fire from a user keystroke
      // arbitrarily long after the handoff landed.
      pendingComposerDraft:
        state.pendingComposerDraft && s !== state.pendingComposerDraft.text
          ? null
          : state.pendingComposerDraft,
    }));
  },
  setComposerAutoSend(v) {
    set({ composerAutoSend: v });
  },
  setPendingSeedPrompt(v) {
    set({ pendingSeedPrompt: v });
  },
  setPendingComposerDraft(flowId, text) {
    set({ pendingComposerDraft: { flowId, text } });
  },
}));
