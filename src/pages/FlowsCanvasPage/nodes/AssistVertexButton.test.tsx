import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssistVertexButton } from './AssistVertexButton';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import type * as XyflowReact from '@xyflow/react';

// useActiveOrgId uses react-router hooks; mock at module level so no Router
// wrapper is needed in these unit tests.
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn().mockReturnValue('org-1'),
}));

// useReactFlow requires ReactFlowProvider; mock to avoid provider boilerplate.
vi.mock('@xyflow/react', async (importOriginal) => {
  const actual = await importOriginal<typeof XyflowReact>();
  return {
    ...actual,
    useReactFlow: vi.fn().mockReturnValue({
      getNode: vi.fn().mockReturnValue(undefined),
      flowToScreenPosition: vi.fn().mockReturnValue({ x: 100, y: 100 }),
    }),
  };
});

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
});
