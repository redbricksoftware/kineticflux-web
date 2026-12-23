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

  it('pendingSeedPrompt is NOT cleared on arriving at its flow (survives the build handoff)', () => {
    // The org-Assist build seed is set while navigating INTO a flow; setActiveFlow
    // must not wipe it (or the StrictMode mount cycle drops the build).
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setPendingSeedPrompt({ flowId: 'flow-2', text: 'build me a flow' });
    useAssistantStore.getState().setActiveFlow('flow-2');
    expect(useAssistantStore.getState().pendingSeedPrompt).toEqual({ flowId: 'flow-2', text: 'build me a flow' });
    useAssistantStore.getState().setPendingSeedPrompt(null);
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  it('drops a pendingSeedPrompt that never reached its flow, on arriving at another one (web-061-01)', () => {
    useAssistantStore.getState().setPendingSeedPrompt({ flowId: 'flow-a', text: 'build me a flow' });
    useAssistantStore.getState().setActiveFlow(null);
    expect(useAssistantStore.getState().pendingSeedPrompt).not.toBeNull();
    useAssistantStore.getState().setActiveFlow('flow-b');
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  // ---------------------------------------------------------------------
  // AUTODIAG Task 7 review, round 3: pendingComposerDraft is now a
  // TARGET-SCOPED, CONVERGENT (not consume-once) handoff. `setActiveFlow`
  // NEVER drains or applies it — that's Composer.tsx's job (a re-applying
  // effect, covered in Composer.test.tsx) — `setActiveFlow` only ever
  // performs the ORIGINAL, pre-campaign composerDraft reset, plus one
  // optional hygiene: dropping a pending draft that's stale (destined for a
  // DIFFERENT real flow than the one just reached).
  //
  // Round-2 assertions that LEGITIMATELY FLIPPED here (both replaced two
  // designs that later proved racy — see assistantStore.ts's field doc
  // comment for the full postmortem):
  //   - "setActiveFlow...atomically drains pendingComposerDraft into
  //     composerDraft" — FALSE now. setActiveFlow never drains; composerDraft
  //     is unconditionally reset to '' same as every other field, and
  //     pendingComposerDraft (when its flowId matches) is left UNTOUCHED,
  //     not drained.
  //   - "setActiveFlow to the SAME flow...still drains a pending draft" —
  //     FALSE now. The same-flowId branch is a pure early-return again,
  //     touching nothing — draining only ever happens in Composer, which
  //     doesn't need setActiveFlow's help for the same-flow case (its own
  //     effect re-fires independently off the pendingComposerDraft
  //     dependency).
  //   - "...and it drains normally once a REAL flow is finally reached" (the
  //     tail of the setActiveFlow(null) test) — REMOVED. setActiveFlow no
  //     longer drains under any circumstances; that assertion belongs to
  //     Composer.test.tsx now.
  // ---------------------------------------------------------------------

  it('setPendingComposerDraft(flowId, text) sets a target-scoped pending draft, independent of composerDraft/composerAutoSend', () => {
    useAssistantStore.getState().setPendingComposerDraft('flow-1', 'hello');
    expect(useAssistantStore.getState().pendingComposerDraft).toEqual({ flowId: 'flow-1', text: 'hello' });
    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  it('setActiveFlow to a REAL flow matching the pending draft leaves it UNTOUCHED (draining is Composer\'s job, not the store\'s)', () => {
    useAssistantStore.getState().setPendingComposerDraft('flow-1', 'diagnose run r-1: connection refused');
    useAssistantStore.getState().setActiveFlow('flow-1');
    // composerDraft gets the ORIGINAL, pre-campaign reset — plain '' — same
    // as every other field. It is NOT populated with the pending text here.
    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(useAssistantStore.getState().pendingComposerDraft).toEqual({
      flowId: 'flow-1',
      text: 'diagnose run r-1: connection refused',
    });
  });

  // Stale-handoff hygiene: the ONE thing setActiveFlow still does to this
  // field. Without it, a pending draft set for a flow the user never
  // actually opens would sit forever and could incorrectly resurface if
  // they visit ITS real destination later in the same session.
  it('setActiveFlow to a REAL flow that does NOT match the pending draft\'s flowId drops the stale pending draft', () => {
    useAssistantStore.getState().setPendingComposerDraft('flow-1', 'destined for flow-1');
    useAssistantStore.getState().setActiveFlow('flow-2'); // different real flow
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  it('setActiveFlow to the SAME flow (no-op transition) leaves a pending draft completely untouched', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setPendingComposerDraft('flow-1', 'same-flow handoff');
    useAssistantStore.getState().setActiveFlow('flow-1'); // same flowId — early-return path, no-op
    expect(useAssistantStore.getState().pendingComposerDraft).toEqual({ flowId: 'flow-1', text: 'same-flow handoff' });
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  // Decision (documented per review, unchanged from round 2): leaving the
  // canvas (setActiveFlow(null), e.g. FlowsCanvasPage's unmount cleanup) is
  // NOT evidence of abandonment — an unmount on the way to a DIFFERENT
  // flow's canvas is part of the handoff journey. pendingComposerDraft is
  // preserved (not drained, not cleared, not hygiene-checked — the stale
  // check only applies on the REAL-destination arm).
  it('setActiveFlow(null) preserves a pending draft destined for a real flow', () => {
    useAssistantStore.getState().setActiveFlow('flow-1');
    useAssistantStore.getState().setPendingComposerDraft('flow-2', 'destined for flow-2');
    useAssistantStore.getState().setActiveFlow(null); // e.g. FlowsCanvasPage unmounting
    expect(useAssistantStore.getState().pendingComposerDraft).toEqual({ flowId: 'flow-2', text: 'destined for flow-2' });
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  // setComposerDraft is the OTHER way pendingComposerDraft dies — any
  // divergent write (a keystroke, the send-path clear, an unrelated
  // prefill) kills it permanently so a convergent drain effect can never
  // fight the user. A write that happens to match pending.text exactly does
  // NOT clear it (harmless either way, but proves the comparison is
  // content-based, not "any setComposerDraft call clears it").
  it('setComposerDraft clears pendingComposerDraft when the new value diverges from the pending text', () => {
    useAssistantStore.getState().setPendingComposerDraft('flow-1', 'the pending text');
    useAssistantStore.getState().setComposerDraft('something the user typed');
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
    expect(useAssistantStore.getState().composerDraft).toBe('something the user typed');
  });

  it('setComposerDraft does NOT clear pendingComposerDraft when the new value matches the pending text exactly', () => {
    useAssistantStore.getState().setPendingComposerDraft('flow-1', 'the pending text');
    useAssistantStore.getState().setComposerDraft('the pending text');
    expect(useAssistantStore.getState().pendingComposerDraft).toEqual({ flowId: 'flow-1', text: 'the pending text' });
  });

  it('setComposerDraft is a no-op on pendingComposerDraft when there is no pending draft', () => {
    useAssistantStore.getState().setComposerDraft('whatever');
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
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
