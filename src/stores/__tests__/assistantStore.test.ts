import { useAssistantStore } from '../assistantStore';
import type { AssistMessageDTO } from '@/api/assist/types';
import { AssistMessageRoleENUM } from '@/api/assist/types';

// Typed message factory so test seeds are real AssistMessageDTOs, not `as never`
// shims. Overrides patch the default shape per-case.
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

describe('assistantStore', () => {
  beforeEach(() => {
    // web-36-F2: explicitly include latestFlowSnapshot and composerAutoSend so
    // the partial reset covers every piece of data state, preventing cross-test
    // leakage if a prior test mutates those fields.
    useAssistantStore.setState({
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
      messages: [makeMessage({ id: 'm-1' })],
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

  it('pendingSeedPrompt is NOT cleared on flow change (survives the build handoff)', () => {
    // The org-Assist build seed is set while navigating INTO a flow; setActiveFlow
    // must not wipe it (or the StrictMode mount cycle drops the build).
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setPendingSeedPrompt('build me a flow');
    useAssistantStore.getState().setActiveFlow('flow-2');
    expect(useAssistantStore.getState().pendingSeedPrompt).toBe('build me a flow');
    useAssistantStore.getState().setPendingSeedPrompt(null);
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  // AUTODIAG Task 7 review fix: DiagnosisPanel / DiagnoseWithAssistButton set
  // this from RunInspectPage (outside the canvas) BEFORE navigating into the
  // flow's canvas. setActiveFlow's flow-change reset must not wipe it — same
  // rationale as pendingSeedPrompt above, but this field is drained WITHOUT
  // auto-sending (Composer.test.tsx covers the drain itself).
  it('pendingComposerDraft is NOT cleared on flow change (survives the cross-page Assist handoff)', () => {
    useAssistantStore.getState().setPendingComposerDraft('diagnose run r-1: connection refused');
    useAssistantStore.getState().setActiveFlow('flow-1');
    expect(useAssistantStore.getState().pendingComposerDraft).toBe('diagnose run r-1: connection refused');
    // composerDraft itself IS reset — proves the two fields are genuinely
    // independent, not that the reset was simply skipped wholesale.
    expect(useAssistantStore.getState().composerDraft).toBe('');
    useAssistantStore.getState().setPendingComposerDraft(null);
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
  });

  it('pendingComposerDraft can be set and cleared independently of composerDraft/composerAutoSend', () => {
    useAssistantStore.getState().setPendingComposerDraft('hello');
    expect(useAssistantStore.getState().pendingComposerDraft).toBe('hello');
    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  it('NaN-safe: malformed costUsd does not poison totalCostUsd', () => {
    useAssistantStore.getState().setConversation('c-1', [
      makeMessage({ id: 'm-1', costUsd: 'abc' }),
      makeMessage({ id: 'm-2', costUsd: '0.01' }),
    ]);
    expect(useAssistantStore.getState().totalCostUsd).toBe(0.01);
    useAssistantStore.getState().appendMessage(makeMessage({ id: 'm-3', costUsd: 'NaN' }));
    expect(useAssistantStore.getState().totalCostUsd).toBe(0.01);
  });
});
