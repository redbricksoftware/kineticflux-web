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
      pendingComposerDraft: null,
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

  // AUTODIAG Task 7 review, round 2, Finding 1: DiagnosisPanel /
  // DiagnoseWithAssistButton set pendingComposerDraft from RunInspectPage
  // (outside the canvas) BEFORE navigating into the flow's canvas.
  // setActiveFlow atomically drains it into composerDraft the moment it
  // transitions to a REAL, different flow — folded into the SAME set() call
  // that performs the rest of the flow-change reset, so there is no
  // separate effect for anything else (e.g. Composer) to race. This
  // replaced a round-1 design where pendingComposerDraft merely SURVIVED the
  // reset and a Composer effect drained it afterward — that effect raced
  // setActiveFlow's own reset when both mounted in the same commit (see
  // Composer.test.tsx's co-mount test for the concrete regression).
  it('setActiveFlow to a REAL, different flow atomically drains pendingComposerDraft into composerDraft', () => {
    useAssistantStore.getState().setPendingComposerDraft('diagnose run r-1: connection refused');
    useAssistantStore.getState().setActiveFlow('flow-1');
    expect(useAssistantStore.getState().composerDraft).toBe('diagnose run r-1: connection refused');
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
    // composerAutoSend is never touched by the drain.
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  it('setActiveFlow to a REAL, different flow with no pending draft leaves composerDraft empty (not "null")', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  // Defensive completeness: a same-flow no-op call must still drain any
  // pending draft immediately. Without this, a draft set for the flow
  // that's ALREADY active would sit un-drained (the different-flowId branch
  // never runs for a same-flow call) and could leak stale into a LATER,
  // unrelated flow's composer the next time setActiveFlow actually fires a
  // real transition.
  it('setActiveFlow to the SAME flow (no-op transition) still drains a pending draft, so it cannot go stale', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setPendingComposerDraft('same-flow handoff');
    useAssistantStore.getState().setActiveFlow('flow-1'); // same flowId — early-return path
    expect(useAssistantStore.getState().composerDraft).toBe('same-flow handoff');
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
  });

  // Decision (documented per review): leaving the canvas (setActiveFlow(null),
  // e.g. FlowsCanvasPage's unmount cleanup) is NOT a delivery point — there's
  // no Composer mounted to show the draft to. pendingComposerDraft is
  // PRESERVED (not drained, not cleared) rather than wiped, because an
  // unmount on the way to a DIFFERENT flow's canvas is part of the handoff
  // journey, not a signal that the user abandoned the Assist prefill.
  it('setActiveFlow(null) preserves (does NOT drain or clear) a pending draft destined for a real flow', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setPendingComposerDraft('destined for flow-2');
    useAssistantStore.getState().setActiveFlow(null); // e.g. FlowsCanvasPage unmounting
    expect(useAssistantStore.getState().pendingComposerDraft).toBe('destined for flow-2');
    // composerDraft IS still reset on the way out — only pendingComposerDraft
    // is exempted.
    expect(useAssistantStore.getState().composerDraft).toBe('');
    // ...and it drains normally once a REAL flow is finally reached.
    useAssistantStore.getState().setActiveFlow('flow-2');
    expect(useAssistantStore.getState().composerDraft).toBe('destined for flow-2');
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
