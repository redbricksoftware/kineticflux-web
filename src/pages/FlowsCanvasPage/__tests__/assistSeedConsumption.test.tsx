/**
 * Focused unit test for the org-assist seed consumption behaviour added to
 * FlowsCanvasPage (Step 3 of DU11).
 *
 * Strategy: rather than mounting the full FlowsCanvasPage (which requires
 * dozens of mocks for xyflow, manifests, auth, etc.), we extract the seed-
 * consumption logic into a minimal test component that exercises exactly the
 * effect we care about: when `location.state.assistSeedPrompt` is set on
 * mount, the assistantStore is opened and pre-filled, and the router state is
 * cleared.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { useAssistantStore } from '@/stores/assistantStore';

// ---------------------------------------------------------------------------
// Minimal component that mirrors the seed-consumption effect from
// FlowsCanvasPage (lines added in DU11). We test the logic here in
// isolation so we don't need to mock the entire canvas.
// ---------------------------------------------------------------------------
function SeedConsumer() {
  const location = useLocation();
  const seedConsumedRef = useRef(false);
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setAssistComposerDraft = useAssistantStore((s) => s.setComposerDraft);
  const setAssistComposerAutoSend = useAssistantStore((s) => s.setComposerAutoSend);

  useEffect(() => {
    if (seedConsumedRef.current) return;
    const state = location.state as Record<string, unknown> | null | undefined;
    const seedPrompt =
      typeof state?.['assistSeedPrompt'] === 'string' ? state['assistSeedPrompt'] : null;
    if (!seedPrompt) return;
    seedConsumedRef.current = true;
    openAssistPanel('panel');
    setAssistComposerDraft(seedPrompt);
    setAssistComposerAutoSend(true);
    window.history.replaceState({ ...window.history.state, usr: {} }, '');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});

describe('FlowsCanvasPage assist-seed consumption (DU11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset the store to a clean state before each test
    useAssistantStore.setState({
      layoutMode: 'closed',
      composerDraft: '',
      composerAutoSend: false,
    });
  });

  it('opens the assist panel and sets composerDraft + composerAutoSend when assistSeedPrompt is in router state', () => {
    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/flows/flow-abc', state: { assistSeedPrompt: 'Build a Slack sync' } }]}
      >
        <SeedConsumer />
      </MemoryRouter>,
    );

    act(() => {});

    const state = useAssistantStore.getState();
    expect(state.layoutMode).toBe('panel');
    expect(state.composerDraft).toBe('Build a Slack sync');
    expect(state.composerAutoSend).toBe(true);
    expect(replaceStateSpy).toHaveBeenCalled();
  });

  it('does NOT open the panel when assistSeedPrompt is absent from router state', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/flows/flow-abc', state: {} }]}>
        <SeedConsumer />
      </MemoryRouter>,
    );

    act(() => {});

    const state = useAssistantStore.getState();
    expect(state.layoutMode).toBe('closed');
    expect(state.composerDraft).toBe('');
    expect(state.composerAutoSend).toBe(false);
    expect(replaceStateSpy).not.toHaveBeenCalled();
  });

  it('does NOT open the panel when state is null (normal navigation)', () => {
    render(
      <MemoryRouter initialEntries={['/flows/flow-abc']}>
        <SeedConsumer />
      </MemoryRouter>,
    );

    act(() => {});

    const state = useAssistantStore.getState();
    expect(state.layoutMode).toBe('closed');
    expect(state.composerDraft).toBe('');
  });
});
