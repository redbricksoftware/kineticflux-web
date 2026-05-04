import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer } from '../composer';
import { useAssistantStore } from '@/stores/assistantStore';

const sendUserTextMock = vi.fn();

// Mock useAssistStream — the real hook calls fetchEventSource() on submit
// which would error in jsdom. We only assert the call shape here.
vi.mock('../hooks/useAssistStream', () => ({
  useAssistStream: () => ({
    sendUserText: sendUserTextMock,
    submitForm: vi.fn(),
  }),
}));

describe('Composer', () => {
  beforeEach(() => {
    sendUserTextMock.mockReset();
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
    expect(screen.getByRole('button', { name: /send/i })).toBeDisabled();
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
});
