import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer } from '../composer';
import { useAssistantStore } from '@/stores/assistantStore';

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
    });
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
      expect((input as HTMLInputElement).value).toBe('');
    });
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
