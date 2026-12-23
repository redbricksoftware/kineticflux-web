import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssistVertexButton } from './AssistVertexButton';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';
import { useComponentAssistStore } from '@/stores/componentAssistStore';

// useActiveOrgId uses react-router hooks; mock at module level so no Router
// wrapper is needed in these unit tests.
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn().mockReturnValue('org-1'),
}));

// Default: Assist is available. Individual tests can override via mockReturnValue.
vi.mock('@/hooks/useAssistAvailability', () => ({
  useAssistAvailability: vi.fn().mockReturnValue({ available: true, reason: null }),
}));

function resetStore(openVertexId: string | null = null) {
  useComponentAssistStore.setState({
    openVertexId,
    userPrompt: '',
    streaming: false,
    proposal: null,
    error: null,
    userEditedFields: new Set<string>(),
    abortController: null,
  });
}

describe('AssistVertexButton', () => {
  beforeEach(() => resetStore());

  it('renders nothing when assistEnabled is false', () => {
    const { container } = render(
      <AssistVertexButton vertexId="v-1" assistEnabled={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('goes by the key of the organization, for svc does not use a personal one here (web-908-06)', () => {
    vi.mocked(useAssistAvailability).mockImplementation((_orgId, purpose) => ({ available: purpose !== 'org', reason: null }));
    const { container } = render(<AssistVertexButton vertexId="v-1" assistEnabled={true} />);
    expect(container).toBeEmptyDOMElement();
    vi.mocked(useAssistAvailability).mockReset().mockReturnValue({ available: true, reason: null });
  });

  it('opens the popover directly when no popover is currently open', async () => {
    render(<AssistVertexButton vertexId="v-1" assistEnabled={true} />);
    await userEvent.click(screen.getByTestId('assist-vertex-button'));
    expect(useComponentAssistStore.getState().openVertexId).toBe('v-1');
    expect(screen.queryByTestId('assist-vertex-confirm')).not.toBeInTheDocument();
  });

  it('shows inline confirm when a different vertex popover is open', async () => {
    resetStore('v-2'); // v-2 is already open
    render(<AssistVertexButton vertexId="v-1" assistEnabled={true} />);
    await userEvent.click(screen.getByTestId('assist-vertex-button'));
    expect(screen.getByTestId('assist-vertex-confirm')).toBeInTheDocument();
    // original popover still open
    expect(useComponentAssistStore.getState().openVertexId).toBe('v-2');
  });

  it('Cancel button keeps the original popover open and hides the confirm', async () => {
    resetStore('v-2');
    render(<AssistVertexButton vertexId="v-1" assistEnabled={true} />);
    await userEvent.click(screen.getByTestId('assist-vertex-button'));
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByTestId('assist-vertex-confirm')).not.toBeInTheDocument();
    expect(useComponentAssistStore.getState().openVertexId).toBe('v-2');
  });

  it('Yes button steals the popover to this vertex', async () => {
    resetStore('v-2');
    render(<AssistVertexButton vertexId="v-1" assistEnabled={true} />);
    await userEvent.click(screen.getByTestId('assist-vertex-button'));
    await userEvent.click(screen.getByTestId('assist-vertex-confirm-yes'));
    expect(screen.queryByTestId('assist-vertex-confirm')).not.toBeInTheDocument();
    expect(useComponentAssistStore.getState().openVertexId).toBe('v-1');
  });

  it('asks outside of the node card, which cuts off what sticks out of it, and does not select the node (web-042-06)', async () => {
    resetStore('v-2');
    const onNodeClick = vi.fn();
    const { container } = render(<div onClick={onNodeClick}><AssistVertexButton vertexId="v-1" assistEnabled={true} /></div>);
    await userEvent.click(screen.getByTestId('assist-vertex-button'));
    const confirm = screen.getByRole('alertdialog');
    expect(container).not.toContainElement(confirm);
    expect(screen.getByRole('button', { name: /cancel/i })).toHaveFocus();
    await userEvent.click(confirm);
    expect(onNodeClick).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.getByTestId('assist-vertex-button')).toHaveFocus();
  });
});
