import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Header } from '../header';
import { useAssistantStore } from '../../../stores/assistantStore';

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
      totalCostUsd: 0.0125,
    });
  });

  it('renders cost in dollars to 4 decimal places', () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    expect(screen.getByText('$0.0125')).toBeInTheDocument();
  });

  it('toggles layout when the mode button is clicked', async () => {
    render(<Header orgId="org-1" flowId="flow-1" />);
    await userEvent.click(screen.getByRole('button', { name: /fullscreen/i }));
    expect(useAssistantStore.getState().layoutMode).toBe('fullscreen');
  });
});
