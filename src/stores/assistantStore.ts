import { create } from 'zustand';
import type { AssistMessageDTO } from '../api/assist/types';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

export type AssistLayoutMode = 'closed' | 'panel' | 'fullscreen';

interface AssistantStoreState {
  flowId: string | null;
  layoutMode: AssistLayoutMode;
  conversationId: string | null;
  messages: AssistMessageDTO[];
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
   * `setActiveFlow`, because the seed is set while navigating INTO the flow —
   * setActiveFlow's flow-change reset (plus React StrictMode's mount
   * run→cleanup→run) would otherwise wipe it before the Composer ever sees it.
   */
  pendingSeedPrompt: string | null;
  /**
   * Non-auto-send analog of `pendingSeedPrompt` — a one-shot composer-draft
   * handoff from a page OUTSIDE the canvas (e.g. RunInspectPage's Diagnosis
   * panel / "Diagnose with Assist" button, AUTODIAG Task 7 review fix).
   * `setActiveFlow` resets `composerDraft` to '' whenever `flowId` changes,
   * which happens on EVERY navigation into a flow's canvas from a page that
   * never set the active flow — so a caller outside the canvas cannot rely
   * on `setComposerDraft` alone; the draft would be wiped before the user
   * ever sees it. Set this field instead (alongside `open('panel')`); the
   * Composer drains it into `composerDraft` as soon as it mounts, then
   * clears it — same drain shape as `pendingSeedPrompt`, except it calls
   * `setComposerDraft` instead of sending, and NEVER touches
   * `composerAutoSend`. Deliberately NOT reset by `setActiveFlow` for the
   * same reason `pendingSeedPrompt` isn't.
   */
  pendingComposerDraft: string | null;

  setActiveFlow(flowId: string | null): void;
  open(mode: 'panel' | 'fullscreen'): void;
  close(): void;
  setLayout(mode: AssistLayoutMode): void;
  setConversation(conversationId: string, messages: AssistMessageDTO[]): void;
  appendMessage(m: AssistMessageDTO): void;
  setTestRunId(id: string | null): void;
  setComposerDraft(s: string): void;
  setComposerAutoSend(v: boolean): void;
  setPendingSeedPrompt(v: string | null): void;
  setPendingComposerDraft(v: string | null): void;
  /**
   * Patch a stored message by id and produce a new `messages` array so
   * subscribers re-render. SSE handlers must use this for per-event updates
   * (text-delta accumulation, tool blocks, usage). Direct in-place mutation
   * of `messages[i]` does NOT trigger re-renders because the selector
   * `(s) => s.messages` compares by reference.
   */
  updateMessage(messageId: string, patch: Partial<AssistMessageDTO>): void;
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
  testRunId: null,
  composerDraft: '',
  composerAutoSend: false,
  pendingSeedPrompt: null,
  pendingComposerDraft: null,

  setActiveFlow(flowId) {
    if (flowId === get().flowId) return;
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
      // NOTE: pendingSeedPrompt is intentionally NOT reset here. It is set while
      // navigating INTO this flow; resetting it on flow-change would race the
      // StrictMode mount cycle and wipe the seed before the Composer drains it.
      // The Composer clears it after sending.
      //
      // NOTE: pendingComposerDraft is likewise intentionally NOT reset here —
      // see its doc comment above. It is set BEFORE navigating INTO this flow
      // from a page outside the canvas; this is precisely the reset it must
      // survive.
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
    set({ conversationId, messages, totalCostUsd: total, testRunId: null });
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
    set({ latestFlowSnapshot: graph });
  },
  setTestRunId(id) {
    set({ testRunId: id });
  },
  setComposerDraft(s) {
    set({ composerDraft: s });
  },
  setComposerAutoSend(v) {
    set({ composerAutoSend: v });
  },
  setPendingSeedPrompt(v) {
    set({ pendingSeedPrompt: v });
  },
  setPendingComposerDraft(v) {
    set({ pendingComposerDraft: v });
  },
}));
