import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentAssistPopover } from '../index';
import { useComponentAssistStore } from '@/stores/componentAssistStore';

// Mock the SSE hook — the real hook calls fetchEventSource() which would error
// in jsdom. We capture invocations to assert the (vertexId, prompt) call shape.
const streamMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../hooks/useComponentAssistStream', () => ({
  useComponentAssistStream: () => streamMock,
}));

// The live vertex-anchor hook requires a ReactFlowProvider + real node
// lookup (see its own test suite in ./hooks/useVertexAnchorPosition.test.tsx
// for that coverage). Mock it here so these tests stay focused on popover UI
// behavior — positioning is asserted by driving the mock's return value.
const { mockUseVertexAnchorPosition } = vi.hoisted(() => ({
  mockUseVertexAnchorPosition: vi.fn().mockReturnValue(null),
}));
vi.mock('../hooks/useVertexAnchorPosition', () => ({
  useVertexAnchorPosition: mockUseVertexAnchorPosition,
}));

const onApplyPatchMock = vi.fn();

function resetStore() {
  useComponentAssistStore.setState({
    openVertexId: null,
    userPrompt: '',
    streaming: false,
    proposal: null,
    error: null,
    userEditedFields: new Set<string>(),
    abortController: null,
  });
}

describe('ComponentAssistPopover', () => {
  beforeEach(() => {
    streamMock.mockClear();
    onApplyPatchMock.mockClear();
    mockUseVertexAnchorPosition.mockReturnValue(null);
    resetStore();
  });

  it('renders nothing when no vertex is open', () => {
    const { container } = render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the prompt form when a vertex is opened and fires stream callback with (vertexId, prompt) on submit', async () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
        settingsOf={(vertexId) => ({ of: vertexId })}
      />,
    );

    expect(screen.getByRole('dialog', { name: /component assist/i })).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/what should i do for this node/i);
    // WEB-XUX-003: the placeholder disappears on input and isn't a
    // substitute for an accessible name (WCAG 4.1.2 / 3.3.2).
    expect(textarea).toHaveAccessibleName('Message Assist about this node');
    await userEvent.type(textarea, 'fill out method as POST');
    await userEvent.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(streamMock).toHaveBeenCalledWith('v-1', 'fill out method as POST', { of: 'v-1' });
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
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );

    expect(
      screen.getByText(/use post because the action creates a resource/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^apply$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^dismiss$/i })).toBeInTheDocument();
  });

  it('clicking Apply with no userEditedFields calls onApplyPatch with the full patch and closes the popover', async () => {
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      proposal: {
        callId: 'call-abc',
        patch: { method: 'POST', url: 'https://example.com' },
        rationale: 'Configure as POST to example.com.',
      },
    });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));

    expect(onApplyPatchMock).toHaveBeenCalledTimes(1);
    expect(onApplyPatchMock).toHaveBeenCalledWith('v-1', {
      method: 'POST',
      url: 'https://example.com',
    });
    // close() runs after applying — popover should be hidden.
    expect(useComponentAssistStore.getState().openVertexId).toBeNull();
  });

  it('Close button aborts an in-flight stream via the store-held AbortController', async () => {
    const controller = new AbortController();
    const abortSpy = vi.spyOn(controller, 'abort');
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      streaming: true,
      abortController: controller,
    });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /close popover/i }));

    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(useComponentAssistStore.getState().openVertexId).toBeNull();
    expect(useComponentAssistStore.getState().abortController).toBeNull();
  });

  it('Dismiss inside ProposalBlock aborts an in-flight stream', async () => {
    // Edge case: a proposal arrived but a follow-up stream is still in flight
    // (or never received `done`). Dismiss must still cancel it.
    const controller = new AbortController();
    const abortSpy = vi.spyOn(controller, 'abort');
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      proposal: {
        callId: 'call-abc',
        patch: { method: 'POST' },
        rationale: 'Configure as POST.',
      },
      abortController: controller,
    });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^dismiss$/i }));

    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(useComponentAssistStore.getState().openVertexId).toBeNull();
  });

  it('focuses textarea when popover opens', () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    const textarea = screen.getByPlaceholderText(/what should i do for this node/i);
    expect(document.activeElement).toBe(textarea);
  });

  it('Escape key closes the popover', async () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(useComponentAssistStore.getState().openVertexId).toBeNull();
  });

  it.each([
    ['a prompt is being typed', { userPrompt: 'fill' }],
    ['the model is thinking', { userPrompt: 'fill', streaming: true }],
    ['a proposal is on the screen', { proposal: { callId: 'c', patch: {}, rationale: '' } }],
    ['an error is on the screen', { error: { code: 'rate_limited', message: 'x' } }],
  ])('a press outside keeps it while %s, and the request goes on (web-027-05)', (_name, state) => {
    const abortController = new AbortController();
    useComponentAssistStore.setState({ openVertexId: 'v-1', abortController, ...state });
    render(<ComponentAssistPopover orgId="org-1" flowId="flow-1" onApplyPatch={onApplyPatchMock} />);
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(abortController.signal.aborted).toBe(false);
  });

  it('a press outside closes it while there is nothing to lose', () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    render(<ComponentAssistPopover orgId="org-1" flowId="flow-1" onApplyPatch={onApplyPatchMock} />);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows "Thinking…" affordance while streaming with no proposal', () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1', streaming: true });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    expect(screen.getByText(/thinking…/i)).toBeInTheDocument();
    // form should be hidden while streaming
    expect(screen.queryByPlaceholderText(/what should i do for this node/i)).not.toBeInTheDocument();
  });

  it('shows the error block when error state is set', () => {
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      error: { code: 'STREAM_ERROR', message: 'connection lost' },
    });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    // humanizeAssistError maps STREAM_ERROR to a friendly message
    expect(screen.getByText(/lost connection while talking/i)).toBeInTheDocument();
    // raw code still visible as secondary debug line
    expect(screen.getByText(/STREAM_ERROR/)).toBeInTheDocument();
  });

  it('close-then-reopen of the same vertex re-renders the prompt form (no submitted-state desync)', async () => {
    // Repro for the desync bug: open → submit → proposal lands → Dismiss →
    // reopen same vertex → blank popover with no form. Now `submitted` is
    // derived from store state, so close() (which clears proposal) restores
    // the form on next open().
    const { rerender } = render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );

    // Open + submit + proposal arrives
    act(() => {
      useComponentAssistStore.getState().open('v-1');
    });
    rerender(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    act(() => {
      useComponentAssistStore.setState({
        proposal: {
          callId: 'call-abc',
          patch: { method: 'POST' },
          rationale: 'Set POST.',
        },
      });
    });
    rerender(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    expect(screen.getByRole('button', { name: /^dismiss$/i })).toBeInTheDocument();

    // Dismiss → close → reopen same vertex
    await userEvent.click(screen.getByRole('button', { name: /^dismiss$/i }));
    act(() => {
      useComponentAssistStore.getState().open('v-1');
    });
    rerender(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );

    // Form should be back, no proposal/error/streaming UI.
    expect(screen.getByPlaceholderText(/what should i do for this node/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^dismiss$/i })).not.toBeInTheDocument();
  });

  it('positions popover at the live vertex anchor when useVertexAnchorPosition returns one', () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    mockUseVertexAnchorPosition.mockReturnValue({ x: 350, y: 90 });
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveStyle({ left: '350px', top: '90px' });
  });

  it('falls back to static position classes when the vertex anchor is null', () => {
    useComponentAssistStore.setState({ openVertexId: 'v-1' });
    mockUseVertexAnchorPosition.mockReturnValue(null);
    render(
      <ComponentAssistPopover
        orgId="org-1"
        flowId="flow-1"
        onApplyPatch={onApplyPatchMock}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('right-4');
    expect(dialog).toHaveClass('top-20');
  });
});
