import { describe, it, expect, beforeEach } from 'vitest';
import { useOrgAssistStore } from './orgAssistStore';
import type { AssistMessageDTO } from '@/api/assist/types';
import { AssistMessageRoleENUM } from '@/api/assist/types';

function makeMessage(overrides: Partial<AssistMessageDTO> = {}): AssistMessageDTO {
  return {
    id: 'm-1',
    conversationId: 'c-1',
    organizationId: 'o-1',
    role: AssistMessageRoleENUM.ASSISTANT,
    blocks: [],
    inputTokens: null,
    outputTokens: null,
    cacheCreationTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    modelId: null,
    createdAt: '',
    ...overrides,
  };
}

function resetStore() {
  useOrgAssistStore.setState({
    conversationId: null,
    messages: [],
    streaming: null,
    totalCostUsd: 0,
    composerDraft: '',
    pendingBuild: null,
  });
}

describe('orgAssistStore', () => {
  beforeEach(resetStore);

  describe('setConversation', () => {
    it('sets conversationId and messages', () => {
      const msgs = [makeMessage({ id: 'm-1' }), makeMessage({ id: 'm-2' })];
      useOrgAssistStore.getState().setConversation('c-1', msgs);
      expect(useOrgAssistStore.getState().conversationId).toBe('c-1');
      expect(useOrgAssistStore.getState().messages).toEqual(msgs);
    });

    it('accumulates totalCostUsd from message costUsd values', () => {
      useOrgAssistStore.getState().setConversation('c-1', [
        makeMessage({ id: 'm-1', costUsd: '0.05' }),
        makeMessage({ id: 'm-2', costUsd: '0.03' }),
      ]);
      expect(useOrgAssistStore.getState().totalCostUsd).toBeCloseTo(0.08);
    });

    it('tolerates null costUsd without poisoning totalCostUsd', () => {
      useOrgAssistStore.getState().setConversation('c-1', [
        makeMessage({ id: 'm-1', costUsd: null }),
        makeMessage({ id: 'm-2', costUsd: '0.01' }),
      ]);
      expect(useOrgAssistStore.getState().totalCostUsd).toBeCloseTo(0.01);
    });
  });

  describe('setConversationId', () => {
    it('sets conversationId without touching messages', () => {
      useOrgAssistStore.getState().setConversation('c-1', [makeMessage({ id: 'm-1' })]);
      useOrgAssistStore.getState().setConversationId('c-2');
      expect(useOrgAssistStore.getState().conversationId).toBe('c-2');
      expect(useOrgAssistStore.getState().messages).toHaveLength(1);
    });

    it('clears conversationId with null', () => {
      useOrgAssistStore.getState().setConversationId('c-1');
      useOrgAssistStore.getState().setConversationId(null);
      expect(useOrgAssistStore.getState().conversationId).toBeNull();
    });
  });

  describe('appendMessage', () => {
    it('appends a message to the list', () => {
      useOrgAssistStore.getState().appendMessage(makeMessage({ id: 'm-1' }));
      useOrgAssistStore.getState().appendMessage(makeMessage({ id: 'm-2' }));
      expect(useOrgAssistStore.getState().messages).toHaveLength(2);
      expect(useOrgAssistStore.getState().messages[1]!.id).toBe('m-2');
    });

    it('accumulates cost from appended messages', () => {
      useOrgAssistStore.getState().appendMessage(makeMessage({ costUsd: '0.10' }));
      useOrgAssistStore.getState().appendMessage(makeMessage({ costUsd: '0.05' }));
      expect(useOrgAssistStore.getState().totalCostUsd).toBeCloseTo(0.15);
    });

    it('NaN-safe: malformed costUsd does not poison totalCostUsd', () => {
      useOrgAssistStore.getState().appendMessage(makeMessage({ costUsd: 'abc' }));
      useOrgAssistStore.getState().appendMessage(makeMessage({ costUsd: '0.02' }));
      expect(useOrgAssistStore.getState().totalCostUsd).toBeCloseTo(0.02);
    });
  });

  describe('updateMessage', () => {
    it('patches the target message and produces a new array', () => {
      useOrgAssistStore.getState().setConversation('c-1', [
        makeMessage({ id: 'm-1', costUsd: null }),
      ]);
      const before = useOrgAssistStore.getState().messages;
      useOrgAssistStore.getState().updateMessage('m-1', { costUsd: '0.07' });
      const after = useOrgAssistStore.getState().messages;
      expect(after).not.toBe(before);
      expect(after[0]!.costUsd).toBe('0.07');
    });

    it('leaves other messages unchanged', () => {
      useOrgAssistStore.getState().setConversation('c-1', [
        makeMessage({ id: 'm-1' }),
        makeMessage({ id: 'm-2' }),
      ]);
      useOrgAssistStore.getState().updateMessage('m-1', { costUsd: '0.01' });
      expect(useOrgAssistStore.getState().messages[1]!.id).toBe('m-2');
      expect(useOrgAssistStore.getState().messages[1]!.costUsd).toBeNull();
    });
  });

  describe('streaming', () => {
    it('setStreaming stores the streaming state', () => {
      useOrgAssistStore.getState().setStreaming({ messageId: 'm-1', pendingFormCallId: null });
      expect(useOrgAssistStore.getState().streaming).toEqual({
        messageId: 'm-1',
        pendingFormCallId: null,
      });
    });

    it('setStreaming(null) clears streaming', () => {
      useOrgAssistStore.getState().setStreaming({ messageId: 'm-1', pendingFormCallId: null });
      useOrgAssistStore.getState().setStreaming(null);
      expect(useOrgAssistStore.getState().streaming).toBeNull();
    });
  });

  describe('addCost', () => {
    it('increments totalCostUsd', () => {
      useOrgAssistStore.getState().addCost(0.03);
      useOrgAssistStore.getState().addCost(0.07);
      expect(useOrgAssistStore.getState().totalCostUsd).toBeCloseTo(0.10);
    });
  });

  describe('composerDraft', () => {
    it('setComposerDraft stores text', () => {
      useOrgAssistStore.getState().setComposerDraft('hello world');
      expect(useOrgAssistStore.getState().composerDraft).toBe('hello world');
    });

    it('setComposerDraft can clear', () => {
      useOrgAssistStore.getState().setComposerDraft('typed');
      useOrgAssistStore.getState().setComposerDraft('');
      expect(useOrgAssistStore.getState().composerDraft).toBe('');
    });
  });

  describe('pendingBuild', () => {
    it('setPendingBuild stores the build intent', () => {
      useOrgAssistStore.getState().setPendingBuild({
        flowId: 'flow-1',
        name: 'My Flow',
        seedPrompt: 'Send a Slack message when a new lead is created',
      });
      expect(useOrgAssistStore.getState().pendingBuild).toEqual({
        flowId: 'flow-1',
        name: 'My Flow',
        seedPrompt: 'Send a Slack message when a new lead is created',
      });
    });

    it('clearPendingBuild removes the stored build intent', () => {
      useOrgAssistStore.getState().setPendingBuild({
        flowId: 'flow-2',
        name: 'Another Flow',
        seedPrompt: 'Do something',
      });
      useOrgAssistStore.getState().clearPendingBuild();
      expect(useOrgAssistStore.getState().pendingBuild).toBeNull();
    });

    it('pendingBuild starts as null', () => {
      expect(useOrgAssistStore.getState().pendingBuild).toBeNull();
    });
  });

  describe('resetConversation', () => {
    it('clears all conversation state', () => {
      useOrgAssistStore.getState().setConversation('c-1', [
        makeMessage({ id: 'm-1', costUsd: '0.10' }),
      ]);
      useOrgAssistStore.getState().setStreaming({ messageId: 'm-1', pendingFormCallId: null });
      useOrgAssistStore.getState().setComposerDraft('draft');
      useOrgAssistStore.getState().setPendingBuild({
        flowId: 'f-1',
        name: 'F',
        seedPrompt: 'p',
      });

      useOrgAssistStore.getState().resetConversation();

      expect(useOrgAssistStore.getState().conversationId).toBeNull();
      expect(useOrgAssistStore.getState().messages).toEqual([]);
      expect(useOrgAssistStore.getState().streaming).toBeNull();
      expect(useOrgAssistStore.getState().totalCostUsd).toBe(0);
      expect(useOrgAssistStore.getState().composerDraft).toBe('');
      expect(useOrgAssistStore.getState().pendingBuild).toBeNull();
    });
  });
});
