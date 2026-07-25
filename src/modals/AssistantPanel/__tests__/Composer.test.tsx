import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StrictMode, useEffect, type ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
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
    useAssistantStore.setState({ pendingSeedPrompt: 'Build a CSV to SFTP flow' });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    await waitFor(() =>
      expect(sendUserTextMock).toHaveBeenCalledWith('Build a CSV to SFTP flow'),
    );
    expect(sendUserTextMock).toHaveBeenCalledTimes(1);
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  it('drains pendingSeedPrompt exactly once under StrictMode (no double send)', async () => {
    useAssistantStore.setState({ pendingSeedPrompt: 'Build it once' });
    render(
      <StrictMode>
        <Composer orgId="org-1" flowId="flow-1" />
      </StrictMode>,
    );
    await waitFor(() => expect(sendUserTextMock).toHaveBeenCalledWith('Build it once'));
    expect(sendUserTextMock).toHaveBeenCalledTimes(1);
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
  });

  it('does NOT drain pendingSeedPrompt while a stream is active', () => {
    useAssistantStore.setState({
      pendingSeedPrompt: 'seed',
      streaming: { messageId: 'm-1', pendingFormCallId: null },
    });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().pendingSeedPrompt).toBe('seed');
  });

  // AUTODIAG Task 7 review, round 2, Finding 1: pendingComposerDraft is now
  // drained INSIDE assistantStore's setActiveFlow (see its doc comment),
  // NOT by a Composer effect — a Composer-side drain effect raced
  // setActiveFlow's own reset effect on the parent when both mounted in the
  // same commit (see the co-mount test below). Composer itself no longer
  // touches pendingComposerDraft at all — it only ever reads composerDraft.
  it('does NOT itself drain pendingComposerDraft — mounting alone leaves it untouched (the store owns the drain)', () => {
    useAssistantStore.setState({ pendingComposerDraft: 'untouched by Composer' });
    render(<Composer orgId="org-1" flowId="flow-1" />);
    expect(useAssistantStore.getState().pendingComposerDraft).toBe('untouched by Composer');
    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(sendUserTextMock).not.toHaveBeenCalled();
  });

  // THE regression test for the round-1 race: when the flow's data is
  // already warm, FlowsCanvasPage renders the full canvas — Composer
  // included — on its FIRST commit, so Composer (child) and FlowsCanvasPage
  // (parent) mount in the SAME commit. React fires passive effects
  // child-before-parent. Round 1's Composer-side drain effect wrote
  // composerDraft first, then the parent's setActiveFlow reset immediately
  // wiped it again — a real bug the round-1 staged-act() tests never
  // exercised (they split the two effects into separate commits). Folding
  // the drain into setActiveFlow's own set() call (assistantStore.ts) makes
  // this structurally race-free: there is no longer a second writer for
  // setActiveFlow to race against, regardless of mount/commit ordering.
  it('co-mount (warm-cache path): parent setActiveFlow effect + child Composer mount in the SAME commit — the draft still survives', async () => {
    useAssistantStore.setState({ flowId: null, pendingComposerDraft: 'Diagnose run r-1: connection refused' });

    render(
      <CanvasMountHarness flowId="flow-1">
        <Composer orgId="org-1" flowId="flow-1" />
      </CanvasMountHarness>,
    );

    await waitFor(() =>
      expect(useAssistantStore.getState().composerDraft).toBe('Diagnose run r-1: connection refused'),
    );
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
    expect(sendUserTextMock).not.toHaveBeenCalled();
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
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
