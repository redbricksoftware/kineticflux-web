/**
 * Focused unit test for the org-assist seed consumption behaviour on
 * FlowsCanvasPage (DU11 + the StrictMode-safety fix).
 *
 * The harness faithfully mirrors FlowsCanvasPage's TWO interacting effects in
 * declaration order — the `setActiveFlow` effect (which resets composer state on
 * flow change) and the seed-consumption effect — so we can reproduce the real
 * failure: under React StrictMode (mount run→cleanup→run), routing the seed
 * through composerDraft/composerAutoSend gets wiped by setActiveFlow's reset
 * before the Composer can drain it. The fix routes the seed through the
 * dedicated `pendingSeedPrompt` field, which setActiveFlow does NOT reset.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { StrictMode, useEffect, useRef } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { useAssistantStore } from '@/stores/assistantStore';

function SeedHarness({ flowId }: { flowId: string }) {
  const location = useLocation();
  const seedConsumedRef = useRef(false);
  const setActiveFlow = useAssistantStore((s) => s.setActiveFlow);
  const openAssistPanel = useAssistantStore((s) => s.open);
  const setPendingSeedPrompt = useAssistantStore((s) => s.setPendingSeedPrompt);

  // Declared BEFORE the seed effect, exactly like FlowsCanvasPage — so the
  // StrictMode cleanup/re-run of this reset interleaves with the seed effect.
  useEffect(() => {
    setActiveFlow(flowId);
    return () => setActiveFlow(null);
  }, [flowId, setActiveFlow]);

  useEffect(() => {
    if (seedConsumedRef.current) return;
    const state = location.state as Record<string, unknown> | null | undefined;
    const seedPrompt =
      typeof state?.['assistSeedPrompt'] === 'string' ? state['assistSeedPrompt'] : null;
    if (!seedPrompt) return;
    seedConsumedRef.current = true;
    openAssistPanel('panel');
    setPendingSeedPrompt({ flowId, text: seedPrompt });
    window.history.replaceState({ ...window.history.state, usr: {} }, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

const replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});

function renderHarness(opts: { state?: unknown; strict?: boolean; flowId?: string }) {
  const flowId = opts.flowId ?? 'flow-abc';
  const tree = (
    <MemoryRouter initialEntries={[{ pathname: `/flows/${flowId}`, state: opts.state }]}>
      <SeedHarness flowId={flowId} />
    </MemoryRouter>
  );
  return render(opts.strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe('FlowsCanvasPage assist-seed consumption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAssistantStore.setState({
      flowId: null,
      layoutMode: 'closed',
      composerDraft: '',
      composerAutoSend: false,
      pendingSeedPrompt: null,
    });
  });

  it('opens the panel and sets pendingSeedPrompt when assistSeedPrompt is in router state', () => {
    renderHarness({ state: { assistSeedPrompt: 'Build a Slack sync' } });
    act(() => {});
    const state = useAssistantStore.getState();
    expect(state.layoutMode).toBe('panel');
    expect(state.pendingSeedPrompt).toEqual({ flowId: 'flow-abc', text: 'Build a Slack sync' });
    expect(replaceStateSpy).toHaveBeenCalled();
  });

  it('survives StrictMode double-invoke + setActiveFlow reset (regression)', () => {
    // With the seed routed through composerDraft/composerAutoSend this assertion
    // fails: setActiveFlow's StrictMode re-run wipes them before the Composer
    // drains. pendingSeedPrompt is exempt from that reset, so it persists.
    renderHarness({ state: { assistSeedPrompt: 'Build under StrictMode' }, strict: true });
    act(() => {});
    const state = useAssistantStore.getState();
    expect(state.pendingSeedPrompt).toEqual({ flowId: 'flow-abc', text: 'Build under StrictMode' });
    expect(state.layoutMode).toBe('panel');
  });

  it('does NOT open the panel or seed when assistSeedPrompt is absent', () => {
    renderHarness({ state: {} });
    act(() => {});
    const state = useAssistantStore.getState();
    expect(state.layoutMode).toBe('closed');
    expect(state.pendingSeedPrompt).toBeNull();
    expect(replaceStateSpy).not.toHaveBeenCalled();
  });

  it('does NOT open the panel when state is null (normal navigation)', () => {
    renderHarness({ state: undefined });
    act(() => {});
    const state = useAssistantStore.getState();
    expect(state.layoutMode).toBe('closed');
    expect(state.pendingSeedPrompt).toBeNull();
  });
});
