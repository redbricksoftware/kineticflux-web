import { create } from 'zustand';
import { withWhatIsShown } from './savedMessages';
import type { PanelMessage } from '@/api/assist/types';

/**
 * Org-level Assist Zustand store.
 *
 * Mirrors `assistantStore.ts` but scoped to the org-level Assist surface
 * (no flowId, no latestFlowSnapshot, no undo, no testRunId, no composerAutoSend).
 *
 * Added: `pendingBuild` — set by the `start_flow_build` result card (DU11)
 * when the assistant proposes creating a new flow. The /assist page consumes
 * it to navigate into the flow editor with a seed prompt.
 */

interface OrgAssistStreaming {
  messageId: string;
  pendingFormCallId: string | null;
}

export interface OrgAssistPendingBuild {
  flowId: string;
  name: string;
  seedPrompt: string;
}

interface OrgAssistStoreState {
  conversationId: string | null;
  messages: PanelMessage[];
  streaming: OrgAssistStreaming | null;
  totalCostUsd: number;
  composerDraft: string;
  /**
   * Set by the `start_flow_build` SSE result card when the assistant triggers
   * a new-flow build. The /assist page observes this and navigates into the
   * flow editor. Cleared by `clearPendingBuild` after navigation.
   */
  pendingBuild: OrgAssistPendingBuild | null;

  setConversation(conversationId: string, messages: PanelMessage[]): void;
  /** Claim a conversation id (from the URL param, or the conversation-meta frame on lazy create). */
  setConversationId(conversationId: string | null): void;
  appendMessage(m: PanelMessage): void;
  /**
   * Patch a stored message by id and produce a new `messages` array so
   * subscribers re-render. SSE handlers must use this for per-event updates
   * (text-delta accumulation, tool blocks, usage). Direct in-place mutation
   * of `messages[i]` does NOT trigger re-renders because the selector
   * `(s) => s.messages` compares by reference.
   */
  updateMessage(messageId: string, patch: Partial<PanelMessage>): void;
  setStreaming(s: OrgAssistStreaming | null): void;
  addCost(usd: number): void;
  setComposerDraft(s: string): void;
  setPendingBuild(build: OrgAssistPendingBuild): void;
  clearPendingBuild(): void;
  /**
   * Reset all conversation state. Call when the active org changes so stale
   * messages from a prior org do not leak into a new org context.
   */
  resetConversation(): void;
}

export const useOrgAssistStore = create<OrgAssistStoreState>((set) => ({
  conversationId: null,
  messages: [],
  streaming: null,
  totalCostUsd: 0,
  composerDraft: '',
  pendingBuild: null,

  setConversation(conversationId, messages) {
    const total = messages.reduce((acc, m) => {
      const n = m.costUsd ? Number.parseFloat(m.costUsd) : 0;
      return acc + (Number.isFinite(n) ? n : 0);
    }, 0);
    set((s) => ({ conversationId, messages: withWhatIsShown(s.messages, messages), totalCostUsd: total }));
  },

  setConversationId(conversationId) {
    set({ conversationId });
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

  setComposerDraft(s) {
    set({ composerDraft: s });
  },

  setPendingBuild(build) {
    set({ pendingBuild: build });
  },

  clearPendingBuild() {
    set({ pendingBuild: null });
  },

  resetConversation() {
    set({
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      composerDraft: '',
      pendingBuild: null,
    });
  },
}));
