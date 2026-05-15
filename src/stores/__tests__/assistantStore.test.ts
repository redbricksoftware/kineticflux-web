import { useAssistantStore } from '../assistantStore';

describe('assistantStore', () => {
  beforeEach(() => {
    useAssistantStore.setState({
      flowId: null,
      layoutMode: 'closed',
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      testRunId: null,
      composerDraft: '',
    });
  });

  it('open() sets layout to panel by default and remembers the flow', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().open('panel');
    expect(useAssistantStore.getState().layoutMode).toBe('panel');
    expect(useAssistantStore.getState().flowId).toBe('flow-1');
  });

  it('close() resets layout to closed', () => {
    useAssistantStore.getState().open('fullscreen');
    useAssistantStore.getState().close();
    expect(useAssistantStore.getState().layoutMode).toBe('closed');
  });

  it('switching flows clears messages and conversation', () => {
    useAssistantStore.setState({
      flowId: 'a',
      conversationId: 'c-1',
      messages: [{ id: 'm-1' } as never],
      totalCostUsd: 1.23,
    });
    useAssistantStore.getState().setActiveFlow('b');
    expect(useAssistantStore.getState().conversationId).toBeNull();
    expect(useAssistantStore.getState().messages).toEqual([]);
    expect(useAssistantStore.getState().totalCostUsd).toBe(0);
  });

  it('testRunId resets on flow change', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setTestRunId('run-123');
    expect(useAssistantStore.getState().testRunId).toBe('run-123');
    useAssistantStore.getState().setActiveFlow('flow-2');
    expect(useAssistantStore.getState().testRunId).toBeNull();
  });

  it('testRunId resets on conversation switch', () => {
    useAssistantStore.getState().setTestRunId('run-abc');
    expect(useAssistantStore.getState().testRunId).toBe('run-abc');
    useAssistantStore.getState().setConversation('c-2', []);
    expect(useAssistantStore.getState().testRunId).toBeNull();
  });

  it('composerDraft can be set and cleared', () => {
    useAssistantStore.getState().setComposerDraft('hello');
    expect(useAssistantStore.getState().composerDraft).toBe('hello');
    useAssistantStore.getState().setComposerDraft('');
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  it('composerDraft clears on flow change', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setComposerDraft('typed');
    useAssistantStore.getState().setActiveFlow('flow-2');
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  it('NaN-safe: malformed costUsd does not poison totalCostUsd', () => {
    useAssistantStore.getState().setConversation('c-1', [
      { id: 'm-1', conversationId: 'c-1', organizationId: 'o-1', role: 'ASSISTANT' as never, blocks: [], inputTokens: null, outputTokens: null, cacheCreationTokens: null, cacheReadTokens: null, costUsd: 'abc', modelId: null, createdAt: '' },
      { id: 'm-2', conversationId: 'c-1', organizationId: 'o-1', role: 'ASSISTANT' as never, blocks: [], inputTokens: null, outputTokens: null, cacheCreationTokens: null, cacheReadTokens: null, costUsd: '0.01', modelId: null, createdAt: '' },
    ]);
    expect(useAssistantStore.getState().totalCostUsd).toBe(0.01);
    useAssistantStore.getState().appendMessage({ id: 'm-3', conversationId: 'c-1', organizationId: 'o-1', role: 'ASSISTANT' as never, blocks: [], inputTokens: null, outputTokens: null, cacheCreationTokens: null, cacheReadTokens: null, costUsd: 'NaN', modelId: null, createdAt: '' });
    expect(useAssistantStore.getState().totalCostUsd).toBe(0.01);
  });
});
