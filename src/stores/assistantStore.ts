import { create } from 'zustand';
import type { AssistMessageDTO } from '../api/assist/types';

export type AssistLayoutMode = 'closed' | 'panel' | 'fullscreen';

interface AssistantStoreState {
  flowId: string | null;
  layoutMode: AssistLayoutMode;
  conversationId: string | null;
  messages: AssistMessageDTO[];
  streaming: { messageId: string; pendingFormCallId: string | null } | null;
  totalCostUsd: number;

  setActiveFlow(flowId: string | null): void;
  open(mode: 'panel' | 'fullscreen'): void;
  close(): void;
  setLayout(mode: AssistLayoutMode): void;
  setConversation(conversationId: string, messages: AssistMessageDTO[]): void;
  appendMessage(m: AssistMessageDTO): void;
  setStreaming(s: AssistantStoreState['streaming']): void;
  addCost(usd: number): void;
}

export const useAssistantStore = create<AssistantStoreState>((set, get) => ({
  flowId: null,
  layoutMode: 'closed',
  conversationId: null,
  messages: [],
  streaming: null,
  totalCostUsd: 0,

  setActiveFlow(flowId) {
    if (flowId === get().flowId) return;
    set({ flowId, conversationId: null, messages: [], streaming: null, totalCostUsd: 0 });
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
    set({ conversationId, messages, totalCostUsd: total });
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
  setStreaming(s) {
    set({ streaming: s });
  },
  addCost(usd) {
    set((s) => ({ totalCostUsd: s.totalCostUsd + usd }));
  },
}));
