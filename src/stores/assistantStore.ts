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

  setActiveFlow(flowId: string | null): void;
  open(mode: 'panel' | 'fullscreen'): void;
  close(): void;
  setLayout(mode: AssistLayoutMode): void;
  setConversation(conversationId: string, messages: AssistMessageDTO[]): void;
  appendMessage(m: AssistMessageDTO): void;
  setTestRunId(id: string | null): void;
  setComposerDraft(s: string): void;
  setComposerAutoSend(v: boolean): void;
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
}));
