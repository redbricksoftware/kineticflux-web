import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Header } from '../header';
import { useAlertStore } from '@/stores/alertStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { assistStreamKey, setStreamController } from '../hooks/assistStreamRegistry';
import { postReset } from '@/api/assist';

// Mock postReset so the Reset button doesn't actually fetch.
vi.mock('@/api/assist', () => ({
  postReset: vi.fn().mockResolvedValue({ id: 'c-2', messages: [] }),
}));

describe('Header', () => {
  beforeEach(() => {
    useAssistantStore.setState({
      flowId: 'flow-1',
      layoutMode: 'panel',
      conversationId: 'c-1',
      messages: [],
      streaming: null,
    });
  });

  it('toggles layout when the mode button is clicked', async () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    await userEvent.click(screen.getByRole('button', { name: /switch to fullscreen/i }));
    expect(useAssistantStore.getState().layoutMode).toBe('fullscreen');
  });

  it('layout-toggle has accessible name "Switch to fullscreen" when in panel mode', () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.getByRole('button', { name: 'Switch to fullscreen' })).toBeInTheDocument();
  });

  it('layout-toggle has accessible name "Switch to panel" when in fullscreen mode', () => {
    useAssistantStore.setState({ layoutMode: 'fullscreen' });
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.getByRole('button', { name: 'Switch to panel' })).toBeInTheDocument();
  });

  it('reset button has accessible name "Reset conversation"', () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.getByRole('button', { name: 'Reset conversation' })).toBeInTheDocument();
  });

  it('clicking Reset calls postReset and updates the conversation via setConversation', async () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset conversation' }));
    await waitFor(() => {
      expect(postReset).toHaveBeenCalledWith('org-1', 'flow-1');
    });
    // setConversation replaces the conversationId and clears messages
    expect(useAssistantStore.getState().conversationId).toBe('c-2');
    expect(useAssistantStore.getState().messages).toHaveLength(0);
  });

  // web-026-04
  it('Reset ends the turn, and the form that waits for an answer', async () => {
    const turn = new AbortController();
    setStreamController(assistStreamKey('org-1', 'flow-1'), turn);
    useAssistantStore.setState({ streaming: { messageId: 'm', pendingFormCallId: 'form' } });
    render(<Header orgId="org-1" flowId="flow-1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset conversation' }));
    await waitFor(() => expect(useAssistantStore.getState().conversationId).toBe('c-2'));
    expect(turn.signal.aborted).toBe(true);
    expect(useAssistantStore.getState().streaming).toBeNull();
  });

  it('says so when the conversation could not be reset', async () => {
    vi.mocked(postReset).mockRejectedValueOnce(new Error('network'));
    render(<Header orgId="org-1" flowId="flow-1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset conversation' }));
    await waitFor(() => expect(useAlertStore.getState().alerts.at(-1)).toMatchObject({ variant: 'error', title: 'The conversation could not be reset' }));
    expect(useAssistantStore.getState().conversationId).toBe('c-1');
  });

  it('clicking Close sets layoutMode to closed', async () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(useAssistantStore.getState().layoutMode).toBe('closed');
  });

  it('does not show cost label when totalCostUsd is 0', () => {
    useAssistantStore.setState({ totalCostUsd: 0 });
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.queryByText(/cost:/i)).not.toBeInTheDocument();
  });

  it('shows formatted cost when totalCostUsd > 0', () => {
    // formatCostCeil2 rounds up to the nearest cent: 0.0042 → $0.01
    useAssistantStore.setState({ totalCostUsd: 0.0042 });
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.getByText('Cost: $0.01')).toBeInTheDocument();
  });

  it('formats cost >= $1 to 2 decimal places', () => {
    useAssistantStore.setState({ totalCostUsd: 1.5 });
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.getByText('Cost: $1.50')).toBeInTheDocument();
  });
});
