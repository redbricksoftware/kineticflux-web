import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentAssistPopover } from '../index';
import { useComponentAssistStore } from '@/stores/componentAssistStore';

// Mock the SSE hook — the real hook calls fetchEventSource() which would error
// in jsdom. We capture invocations to assert the (vertexId, prompt) call shape.
const streamMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../hooks/useComponentAssistStream', () => ({
  useComponentAssistStream: () => streamMock,
}));

describe('ComponentAssistPopover', () => {
  beforeEach(() => {
    streamMock.mockClear();
    // Reset to a fully closed/empty state before each test so the popover's
    // openVertexId-gated render is exercised cleanly.
    useComponentAssistStore.setState({
      openVertexId: null,
      userPrompt: '',
      streaming: false,
      proposal: null,
      error: null,
      userEditedFields: new Set<string>(),
    });
  });

  it('renders nothing when no vertex is open', () => {
    const { container } = render(
      <ComponentAssistPopover orgId="org-1" flowId="flow-1" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the prompt form when a vertex is opened and fires stream callback with (vertexId, prompt) on submit', async () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    render(<ComponentAssistPopover orgId="org-1" flowId="flow-1" />);

    expect(screen.getByRole('dialog', { name: /component assist/i })).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/what should i do for this node/i);
    await userEvent.type(textarea, 'fill out method as POST');
    await userEvent.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(streamMock).toHaveBeenCalledWith('v-1', 'fill out method as POST');
  });

  it('shows the proposal when streaming completes (proposal is set on the store)', () => {
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      proposal: {
        callId: 'call-abc',
        patch: { method: 'POST' },
        rationale: 'Use POST because the action creates a resource.',
      },
    });
    render(<ComponentAssistPopover orgId="org-1" flowId="flow-1" />);

    expect(
      screen.getByText(/use post because the action creates a resource/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^apply$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^dismiss$/i })).toBeInTheDocument();
  });
});
