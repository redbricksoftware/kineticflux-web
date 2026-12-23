import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StrictMode, useEffect, type ReactNode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer } from '../composer';
import { useAssistantStore } from '@/stores/assistantStore';
import { ASSIST_MESSAGE_MAX_TEXT_LENGTH } from '@/lib/assistMessageLimits';

// Minimal stand-in for FlowsCanvasPage's own mount effect
// (`useEffect(() => { setActiveFlow(flowId); return () => setActiveFlow(null); }, [flowId, setActiveFlow]);`,
// FlowsCanvasPage.tsx:197-201) — reproduces the EXACT React effect-firing
// order a real co-mount produces (child effects fire before parent effects
// within the same commit) without pulling in FlowsCanvasPage's full
// xyflow/manifest dependency graph. Used by the co-mount test below (AUTODIAG
// Task 7 review, round 2, Finding 1).
function CanvasMountHarness({ flowId, children }: { flowId: string; children: ReactNode }) {
  const setActiveFlow = useAssistantStore((s) => s.setActiveFlow);
  useEffect(() => {
    setActiveFlow(flowId);
    return () => setActiveFlow(null);
  }, [flowId, setActiveFlow]);
  return <>{children}</>;
}

const sendUserTextMock = vi.fn();
const abortMock = vi.fn();

// Mock useAssistStream — the real hook calls fetchEventSource() on submit
// which would error in jsdom. We only assert the call shape here.
vi.mock('../hooks/useAssistStream', () => ({
  useAssistStream: () => ({
    sendUserText: sendUserTextMock,
    submitForm: vi.fn(),
    abort: abortMock,
  }),
}));

describe('Composer', () => {
  beforeEach(() => {
    sendUserTextMock.mockReset();
    abortMock.mockReset();
    useAssistantStore.setState({
      flowId: 'flow-1',
      layoutMode: 'panel',
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      composerDraft: '',
      composerAutoSend: false,
      pendingSeedPrompt: null,
      pendingComposerDraft: null,
    });
  });

  // WEB-XUX-003: the composer's only descriptive text used to be a
  // placeholder, which disappears on input and isn't a substitute for an
  // accessible name (WCAG 4.1.2 / 3.3.2).
  it('has an accessible name via aria-label (not placeholder-only)', () => {
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(screen.getByRole('textbox', { name: 'Message Assist' })).toBeInTheDocument();
  });

  it('disables when streaming has a pendingFormCallId (placeholder swaps to submit-the-form copy)', () => {
    useAssistantStore.setState({
      streaming: { messageId: 'm-1', pendingFormCallId: 'c-1' },
    });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    const input = screen.getByPlaceholderText(/submit the form above to continue/i);
    expect(input).toBeDisabled();
    // During form-prompt the Send button is rendered (disabled) — Stop is
    // suppressed because there is no live SSE to interrupt.
    const btn = screen.getByRole('button', { name: /send/i });
    expect(btn).toBeDisabled();
    expect(screen.queryByRole('button', { name: /stop the assistant/i })).not.toBeInTheDocument();
  });

  it('sends user text on submit (calls sendUserText from useAssistStream)', async () => {
    render(<Composer orgId="org-1" flowId="flow-1" />);
    await userEvent.type(screen.getByPlaceholderText(/ask assist/i), 'hello');
    await userEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(sendUserTextMock).toHaveBeenCalledWith('hello');
  });

  it('clears the input after submit', async () => {
    render(<Composer orgId="org-1" flowId="flow-1" />);
    const input = screen.getByPlaceholderText(/ask assist/i);
    await userEvent.type(input, 'hello');
    await userEvent.click(screen.getByRole('button', { name: /send/i }));
    await waitFor(() => {
      expect((input as HTMLTextAreaElement).value).toBe('');
    });
  });

  it('renders a textarea (multi-line capable), not a single-line input', () => {
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(screen.getByPlaceholderText(/ask assist/i).tagName).toBe('TEXTAREA');
  });

  it('submits on Enter without Shift', async () => {
    render(<Composer orgId="org-1" flowId="flow-1" />);
    await userEvent.type(screen.getByPlaceholderText(/ask assist/i), 'hello{enter}');
    expect(sendUserTextMock).toHaveBeenCalledWith('hello');
  });

  it('Shift+Enter inserts a newline and does NOT submit', async () => {
    render(<Composer orgId="org-1" flowId="flow-1" />);
    const input = screen.getByPlaceholderText(/ask assist/i);
    await userEvent.type(input, 'line1{Shift>}{Enter}{/Shift}line2');
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect((input as HTMLTextAreaElement).value).toContain('\n');
  });

  it('streaming-without-form disables the input and swaps Send to Stop', () => {
    useAssistantStore.setState({
      streaming: { messageId: 'm-1', pendingFormCallId: null },
    });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(screen.getByPlaceholderText(/assist is working/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^send$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /stop the assistant/i })).toBeEnabled();
  });

  it('drains pendingSeedPrompt: auto-sends the build seed once, then clears it', async () => {
    useAssistantStore.setState({ pendingSeedPrompt: { flowId: 'flow-1', text: 'Build a CSV to SFTP flow' } });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    await waitFor(() =>
      expect(sendUserTextMock).toHaveBeenCalledWith('Build a CSV to SFTP flow'),
    );
    expect(sendUserTextMock).toHaveBeenCalledTimes(1);
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  it('drains pendingSeedPrompt exactly once under StrictMode (no double send)', async () => {
    useAssistantStore.setState({ pendingSeedPrompt: { flowId: 'flow-1', text: 'Build it once' } });
    render(
      <StrictMode>
        <Composer orgId="org-1" flowId="flow-1" />
      </StrictMode>,
    );
    await waitFor(() => expect(sendUserTextMock).toHaveBeenCalledWith('Build it once'));
    expect(sendUserTextMock).toHaveBeenCalledTimes(1);
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  it('does not send the build seed of another flow (web-061-01)', () => {
    useAssistantStore.setState({ pendingSeedPrompt: { flowId: 'flow-of-the-build', text: 'Build it' } });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(sendUserTextMock).not.toHaveBeenCalled();
  });

  it('does NOT drain pendingSeedPrompt while a stream is active', () => {
    useAssistantStore.setState({
      pendingSeedPrompt: { flowId: 'flow-1', text: 'seed' },
      streaming: { messageId: 'm-1', pendingFormCallId: null },
    });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().pendingSeedPrompt?.text).toBe('seed');
  });

  // ---------------------------------------------------------------------
  // AUTODIAG Task 7 review, round 3: pendingComposerDraft is now CONVERGENT,
  // not consume-once. Composer owns a re-applying drain effect
  // (composer.tsx) that re-asserts composerDraft = pending.text whenever it
  // observes them diverge WHILE flowId matches the destination — it never
  // clears pending itself. Round 2's design (an atomic, one-shot drain
  // folded into setActiveFlow) looked race-free for a plain co-mount, but a
  // re-review found it did NOT survive React StrictMode's
  // mount→cleanup→mount cycle: setup#1 drained+cleared pending, cleanup's
  // setActiveFlow(null) wiped composerDraft, setup#2 had nothing left to
  // drain — the draft was lost in EVERY dev session. Consume-once semantics
  // fundamentally cannot survive a lifecycle that fires wipe/drain more than
  // once; a convergent, re-applying drain can, because it doesn't matter how
  // many times the wipe fires — the effect just re-applies again each time,
  // and provably terminates once composerDraft === pending.text.
  // ---------------------------------------------------------------------

  it('drains a matching pending draft on a plain mount (flowId already matches, no co-mount involved)', async () => {
    useAssistantStore.setState({
      flowId: 'flow-1',
      pendingComposerDraft: { flowId: 'flow-1', text: 'Diagnose run r-1: connection refused' },
    });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    await waitFor(() =>
      expect(useAssistantStore.getState().composerDraft).toBe('Diagnose run r-1: connection refused'),
    );
    // UNLIKE round 1/2: the drain does NOT clear pendingComposerDraft. It
    // dies only via a divergent setComposerDraft call or setActiveFlow's
    // stale-mismatch hygiene — never via the drain itself.
    expect(useAssistantStore.getState().pendingComposerDraft).toEqual({
      flowId: 'flow-1',
      text: 'Diagnose run r-1: connection refused',
    });
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  // Round 1's original regression test — still required to stay green:
  // when the flow's data is already warm, FlowsCanvasPage renders the full
  // canvas (Composer included) on its FIRST commit, so Composer (child) and
  // FlowsCanvasPage (parent) mount in the SAME commit. React fires passive
  // effects child-before-parent.
  it('co-mount (warm-cache path, non-StrictMode): parent setActiveFlow effect + child Composer mount in the SAME commit — the draft still converges', async () => {
    useAssistantStore.setState({
      flowId: null,
      pendingComposerDraft: { flowId: 'flow-1', text: 'Diagnose run r-1: connection refused' },
    });

    render(
      <CanvasMountHarness flowId="flow-1">
        <Composer orgId="org-1" flowId="flow-1" />
      </CanvasMountHarness>,
    );

    await waitFor(() =>
      expect(useAssistantStore.getState().composerDraft).toBe('Diagnose run r-1: connection refused'),
    );
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  // THE re-reviewer's reproduction — the round-2 fix's actual bug. React
  // StrictMode (dev-only, but every local dev session) double-invokes
  // effects: mount → cleanup → mount, all synchronously. This test MUST be
  // (and was, per the git-stash RED capture in the round-3 fix report)
  // green only against the round-3 convergent design — round 2's
  // consume-once drain loses the draft here: setup#1 drains+clears pending,
  // cleanup's setActiveFlow(null) wipes composerDraft, setup#2 finds
  // pendingComposerDraft already null and has nothing left to drain.
  it('StrictMode: parent mount→cleanup→mount cycle still converges to the correct draft (the re-reviewer\'s reproduction)', async () => {
    useAssistantStore.setState({
      flowId: null,
      pendingComposerDraft: { flowId: 'flow-1', text: 'Diagnose run r-1: connection refused' },
    });

    render(
      <StrictMode>
        <CanvasMountHarness flowId="flow-1">
          <Composer orgId="org-1" flowId="flow-1" />
        </CanvasMountHarness>
      </StrictMode>,
    );

    await waitFor(() =>
      expect(useAssistantStore.getState().composerDraft).toBe('Diagnose run r-1: connection refused'),
    );
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  it('user-edit-after-drain: typing after the handoff lands clears pendingComposerDraft, and a later setActiveFlow cycle does not resurrect the old draft', async () => {
    useAssistantStore.setState({
      flowId: 'flow-1',
      pendingComposerDraft: { flowId: 'flow-1', text: 'Diagnose run r-1: connection refused' },
    });
    render(<Composer orgId="org-1" flowId="flow-1" />);

    await waitFor(() =>
      expect(useAssistantStore.getState().composerDraft).toBe('Diagnose run r-1: connection refused'),
    );

    await userEvent.type(screen.getByRole('textbox', { name: 'Message Assist' }), 'X');
    await waitFor(() => expect(useAssistantStore.getState().pendingComposerDraft).toBeNull());

    // A later setActiveFlow cycle (e.g. another StrictMode-style
    // remount, or the user navigating away and back) resets composerDraft
    // to '' same as always — but with pending now null, there is nothing
    // left to re-apply, so the OLD draft text must not resurrect.
    act(() => {
      useAssistantStore.getState().setActiveFlow(null);
    });
    act(() => {
      useAssistantStore.getState().setActiveFlow('flow-1');
    });
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  it('different-flow pending: canvas mounts a DIFFERENT flow than the pending draft targets — never applied, and the stale pending is dropped (hygiene)', async () => {
    useAssistantStore.setState({
      flowId: null,
      pendingComposerDraft: { flowId: 'flow-1', text: 'for flow-1 only' },
    });

    render(
      <CanvasMountHarness flowId="flow-2">
        <Composer orgId="org-1" flowId="flow-2" />
      </CanvasMountHarness>,
    );

    await waitFor(() => expect(useAssistantStore.getState().flowId).toBe('flow-2'));

    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull(); // setActiveFlow's stale-mismatch hygiene
    expect(sendUserTextMock).not.toHaveBeenCalled();
  });

  // The assistant now asks users to paste sample payloads; an over-limit paste
  // used to 400 → opaque "stream_fatal: SSE rejected: 400". Block it up front with
  // a clear message instead.
  it('disables Send and shows the character-limit message when the draft exceeds the max', () => {
    useAssistantStore.setState({ composerDraft: 'a'.repeat(ASSIST_MESSAGE_MAX_TEXT_LENGTH + 1) });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(screen.getByRole('button', { name: /send/i })).toBeDisabled();
    expect(screen.getByText(/too long/i)).toBeInTheDocument();
    // The message names the limit so the user knows the ceiling.
    expect(screen.getByText(new RegExp(String(ASSIST_MESSAGE_MAX_TEXT_LENGTH)))).toBeInTheDocument();
  });

  it('does NOT send and preserves the draft when Enter is pressed over the limit', async () => {
    const long = 'a'.repeat(ASSIST_MESSAGE_MAX_TEXT_LENGTH + 5);
    useAssistantStore.setState({ composerDraft: long });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Message Assist' }), '{enter}');
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().composerDraft).toBe(long);
  });

  it('allows sending a draft exactly at the limit (boundary is inclusive)', async () => {
    useAssistantStore.setState({ composerDraft: 'a'.repeat(ASSIST_MESSAGE_MAX_TEXT_LENGTH) });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    const btn = screen.getByRole('button', { name: /send/i });
    expect(btn).toBeEnabled();
    await userEvent.click(btn);
    expect(sendUserTextMock).toHaveBeenCalledTimes(1);
  });

  it('Stop click calls useAssistStream.abort and onRefetchConversation', async () => {
    useAssistantStore.setState({
      streaming: { messageId: 'm-1', pendingFormCallId: null },
    });
    const refetch = vi.fn().mockResolvedValue(undefined);
    render(<Composer orgId="org-1" flowId="flow-1" onRefetchConversation={refetch} />);
    await userEvent.click(screen.getByRole('button', { name: /stop the assistant/i }));
    expect(abortMock).toHaveBeenCalledOnce();
    expect(refetch).toHaveBeenCalledOnce();
  });
});
