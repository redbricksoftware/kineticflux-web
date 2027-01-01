import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { CanvasToolbarPill, type CanvasToolbarPillProps } from './CanvasToolbarPill';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAlertStore } from '@/stores/alertStore';

// ------------------------------------------------------------------
// Mock @xyflow/react — useNodes is called (via useFlowTypedInputs) by
// TestRunButton/RunButton/CanvasToolbarPill's run-published action.
// ------------------------------------------------------------------
const mockUseNodes = vi.fn(() => [] as unknown[]);
const mockUseEdges = vi.fn(() => [] as unknown[]);
vi.mock('@xyflow/react', () => ({
  useNodes: () => mockUseNodes(),
  useEdges: () => mockUseEdges(),
}));

let mockManifests = new Map<string, ComponentManifestDTO>();
vi.mock('../../nodes/TranslatedManifestsContext', () => ({
  useTranslatedManifestsCtx: () => mockManifests,
}));

// ------------------------------------------------------------------
// Mock ../../runs/RunEventsContext — control runStatus/connectionStatus for
// running-state and RES-WEB-3a stream-indicator tests.
// ------------------------------------------------------------------
let mockRunStatus = 'idle';
// Defaults to 'connected' so every pre-existing test below (none of which
// care about stream health) keeps seeing exactly ONE pill-status-chip.
let mockConnectionStatus: 'connecting' | 'connected' | 'reconnecting' | 'error' = 'connected';
vi.mock('../../runs/RunEventsContext', () => ({
  useRunNodeStatusContext: () => ({
    runStatus: mockRunStatus,
    vertexStatus: new Map(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    lastEventId: null,
    contentBlocks: [],
    loopProgress: new Map(),
    logs: [],
    connectionStatus: mockConnectionStatus,
  }),
}));

// ------------------------------------------------------------------
// Mock @/api/flows/useFlowComponentDrift — no drift data (UpdateComponentsButton self-hides)
// ------------------------------------------------------------------
vi.mock('@/api/flows/useFlowComponentDrift', () => ({
  useFlowComponentDrift: () => ({ data: undefined }),
}));

// ------------------------------------------------------------------
// Mock @/api/flow-todos/useFlowTodos — no todos data (FlowTodosButton
// renders with badge hidden; the modal stays closed in every test here so
// its own useFlowTodos/mutation hooks never mount).
// ------------------------------------------------------------------
vi.mock('@/api/flow-todos/useFlowTodos', () => ({
  useFlowTodos: () => ({ data: undefined }),
}));

// ------------------------------------------------------------------
// Mock @/api/flows/usePublishFlow and useRunFlow — light stubs, no real HTTP
// ------------------------------------------------------------------
const publishMutateAsync = vi.fn().mockResolvedValue({});
vi.mock('@/api/flows/usePublishFlow', () => ({
  usePublishFlow: () => ({ mutateAsync: publishMutateAsync, isPending: false }),
}));

const runMutateAsync = vi.fn().mockResolvedValue({ flowRunId: 'run-x' });
vi.mock('@/api/flows/useRunFlow', () => ({
  useRunFlow: () => ({ mutateAsync: runMutateAsync, isPending: false }),
}));

// ------------------------------------------------------------------
// Mock @/api/runs — cancelRun (StopButton)
// ------------------------------------------------------------------
vi.mock('@/api/runs', () => ({
  cancelRun: vi.fn().mockResolvedValue(undefined),
}));

// ------------------------------------------------------------------
// Mock @/auth/useActiveOrgId and @/hooks/useAssistAvailability — same pattern
// AssistToggleButton.test.tsx uses.
// ------------------------------------------------------------------
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'o',
}));
vi.mock('@/hooks/useAssistAvailability', () => ({
  useAssistAvailability: () => ({ available: true, reason: null }),
}));

const baseProps: CanvasToolbarPillProps = {
  orgId: 'o',
  flowId: 'f',
  flow: { isActive: true },
  mode: 'edit',
  dirty: false,
  saving: false,
  draftVersionId: 'v1',
  publishedVersionId: 'v1',
  activeFlowRunId: null,
  isReadOnly: false,
  isLocked: false,
  lockedByUserId: null,
  lockedAt: null,
  currentUserId: 'u',
  canEdit: true,
  canPublish: true,
  canExecute: true,
  canForceUnlock: false,
  canCreatePlatformTemplate: false,
  canSubmitProServiceQuote: false,
  authSectionsPresent: false,
  authPanelOpen: false,
  onToggleAuth: vi.fn(),
  depsPaneOpen: false,
  onToggleDeps: vi.fn(),
  // onSave resolves `true`/`false` on the boolean save-success contract
  // (WEB-BUG-003) — an `undefined` mock resolution here would be stale vs
  // the CanvasToolbarPillProps.onSave: () => Promise<boolean> contract.
  onSave: vi.fn().mockResolvedValue(true),
  onRunStarted: vi.fn(),
  onPublished: vi.fn(),
  onPublishFailed: vi.fn(),
  onUpgraded: vi.fn(),
  onCreateTemplate: vi.fn(),
  onRequestProServices: vi.fn(),
  settingsProps: {
    flowId: 'f',
    organizationId: 'o',
    canEdit: true,
    canPublish: true,
    hasCostBearing: false,
    flow: { name: 'Test Flow', description: null, icon: null, gradient: null },
    flowFailureContact: null,
    draftVersionId: 'v1',
    publishedVersionId: 'v1',
    flowDataForEstimate: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    dirty: false,
    onSave: vi.fn().mockResolvedValue(undefined),
    onDiscard: vi.fn(),
  },
};

function pill(props: CanvasToolbarPillProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/flows/f']}>
        <Routes>
          <Route path="/flows/:id" element={<CanvasToolbarPill {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function openOverflow() {
  await userEvent.click(await screen.findByTestId('pill-overflow-trigger'));
}

describe('CanvasToolbarPill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRunStatus = 'idle';
    mockConnectionStatus = 'connected';
    mockUseNodes.mockReturnValue([]);
    mockUseEdges.mockReturnValue([]);
    mockManifests = new Map();
    sessionStorage.clear();
    useAssistantStore.setState({ layoutMode: 'closed' });
    useAlertStore.setState({ alerts: [] });
  });

  it('publishedClean: Run CTA + Published chip, no Save, no Publish', () => {
    render(pill(baseProps));

    const runBtn = screen.getByTestId('run-button');
    expect(runBtn.className).toContain('bg-emerald-600');
    expect(screen.queryByTestId('publish-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Published');
  });

  it('editing: Save CTA + Unsaved chip + "Save and test"; Publish hidden', () => {
    render(pill({ ...baseProps, dirty: true }));

    expect(screen.getByTestId('save-button')).toBeInTheDocument();
    expect(screen.queryByTestId('publish-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('run-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Unsaved changes');
    expect(screen.getByTestId('test-run-button')).toHaveTextContent('Save and test');
  });

  it('never published: Draft chip + Publish button, no Published or Run published', async () => {
    render(pill({ ...baseProps, draftVersionId: 'v1', publishedVersionId: null }));

    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent(/^Draft$/);
    expect(screen.getByTestId('publish-button')).toHaveTextContent(/^Publish$/);
    expect(screen.queryByTestId('run-button')).not.toBeInTheDocument();

    await openOverflow();
    expect(screen.queryByTestId('run-published-item')).not.toBeInTheDocument();
  });

  it('savedAhead: Publish CTA + Draft-ahead chip; run-button absent from pill; Run published in overflow', async () => {
    render(pill({ ...baseProps, draftVersionId: 'v2', publishedVersionId: 'v1' }));

    expect(screen.getByTestId('publish-button')).toBeInTheDocument();
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Draft ahead of published');
    expect(screen.queryByTestId('run-button')).not.toBeInTheDocument();

    await openOverflow();
    expect(await screen.findByTestId('run-published-item')).toBeInTheDocument();
  });

  it('running: Stop CTA + Running chip; test button hidden', () => {
    mockRunStatus = 'running';
    render(pill({ ...baseProps, activeFlowRunId: 'r1' }));

    expect(screen.getByTestId('stop-button')).toBeInTheDocument();
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Running…');
    expect(screen.queryByTestId('test-run-button')).not.toBeInTheDocument();
  });

  it('running without FLOW_EXECUTE: Stop CTA absent (WEB-SEC-009)', () => {
    mockRunStatus = 'running';
    render(pill({ ...baseProps, activeFlowRunId: 'r1', canExecute: false }));

    expect(screen.queryByTestId('stop-button')).not.toBeInTheDocument();
    // Running chip still communicates state — only the destructive action is gated.
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Running…');
  });

  // RES-WEB-3a: canvas run-status visibility on SSE outage.
  it('running + connected: no separate stream chip (the common healthy case stays quiet)', () => {
    mockRunStatus = 'running';
    mockConnectionStatus = 'connected';
    render(pill({ ...baseProps, activeFlowRunId: 'r1' }));

    expect(screen.queryByTestId('pill-stream-status-chip')).not.toBeInTheDocument();
  });

  it('running + reconnecting: shows a pulsing "Reconnecting…" stream chip alongside the Running chip', () => {
    mockRunStatus = 'running';
    mockConnectionStatus = 'reconnecting';
    render(pill({ ...baseProps, activeFlowRunId: 'r1' }));

    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Running…');
    const streamChip = screen.getByTestId('pill-stream-status-chip');
    expect(streamChip).toHaveTextContent('Reconnecting…');
    expect(streamChip.querySelector('[data-testid="pill-chip-dot"]')?.className).toContain('motion-safe:animate-pulse');
  });

  it('running + connecting: shows a "Connecting…" stream chip', () => {
    mockRunStatus = 'running';
    mockConnectionStatus = 'connecting';
    render(pill({ ...baseProps, activeFlowRunId: 'r1' }));

    expect(screen.getByTestId('pill-stream-status-chip')).toHaveTextContent('Connecting…');
  });

  it('running + error: shows a non-pulsing "Live updates lost" stream chip (stream gave up; REST resync takes over)', () => {
    mockRunStatus = 'running';
    mockConnectionStatus = 'error';
    render(pill({ ...baseProps, activeFlowRunId: 'r1' }));

    const streamChip = screen.getByTestId('pill-stream-status-chip');
    expect(streamChip).toHaveTextContent('Live updates lost');
    expect(streamChip.querySelector('[data-testid="pill-chip-dot"]')?.className).not.toContain('animate-pulse');
  });

  it('not running: no stream chip even when connectionStatus is unhealthy (gated on an active run)', () => {
    mockRunStatus = 'idle';
    mockConnectionStatus = 'reconnecting';
    render(pill(baseProps));

    expect(screen.queryByTestId('pill-stream-status-chip')).not.toBeInTheDocument();
  });

  it('combines version badge and status chip, and shows Cancelled pill with inline Hide this run ×', async () => {
    const onClearRun = vi.fn();
    mockRunStatus = 'cancelled';
    render(pill({ ...baseProps, draftVersionId: 'd4', publishedVersionId: 'p3', draftVersionNumber: 4, publishedVersionNumber: 3, activeFlowRunId: 'r1', onClearRun }));

    const chip = screen.getByTestId('pill-status-chip');
    expect(chip).toHaveTextContent('v4·Draft ahead of published');
    expect(screen.getByTestId('pill-version-badge')).toHaveTextContent('v4');
    expect(screen.getByTestId('run-cancelled-pill')).toHaveTextContent('Cancelled');
    const clearBtn = screen.getByTestId('clear-run-button');
    expect(clearBtn).toHaveAttribute('title', 'Hide this run');
    expect(screen.getByTestId('run-cancelled-pill')).toContainElement(clearBtn);
    await userEvent.click(clearBtn);
    expect(onClearRun).toHaveBeenCalledTimes(1);
  });

  it('shows Finished pill with inline Hide this run × when runStatus is succeeded', () => {
    mockRunStatus = 'succeeded';
    render(pill({ ...baseProps, activeFlowRunId: 'r1', onClearRun: vi.fn() }));

    expect(screen.getByTestId('run-finished-pill')).toHaveTextContent('Finished');
    expect(screen.getByTestId('run-finished-pill')).toContainElement(screen.getByTestId('clear-run-button'));
  });

  it('readOnly: viewOnly chip + quiet Run; assist/auth/pro-services hidden', () => {
    render(pill({ ...baseProps, isReadOnly: true, canSubmitProServiceQuote: true, authSectionsPresent: true }));

    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('View only');
    const runBtn = screen.getByTestId('run-button');
    expect(runBtn).toBeInTheDocument();
    expect(runBtn.className).not.toContain('bg-emerald-600');
    expect(screen.queryByTestId('assist-toggle-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('auth-panel-toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('request-pro-services-button')).not.toBeInTheDocument();
  });

  it('auth toggle: shown only with connector-instance targets; clicking calls onToggleAuth; active when open', async () => {
    const onToggleAuth = vi.fn();
    const { rerender } = render(pill(baseProps));
    expect(screen.queryByTestId('auth-panel-toggle')).not.toBeInTheDocument();

    rerender(pill({ ...baseProps, authSectionsPresent: true, onToggleAuth }));
    const toggle = screen.getByTestId('auth-panel-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(onToggleAuth).toHaveBeenCalledTimes(1);

    rerender(pill({ ...baseProps, authSectionsPresent: true, authPanelOpen: true, onToggleAuth }));
    expect(screen.getByTestId('auth-panel-toggle')).toHaveAttribute('aria-pressed', 'true');
  });

  it('overflow always offers Dependencies; createTemplate only with the platform perm', async () => {
    const { rerender } = render(pill(baseProps));
    await openOverflow();
    expect(await screen.findByTestId('deps-pane-toggle')).toBeInTheDocument();
    expect(screen.queryByTestId('create-template-button')).not.toBeInTheDocument();

    rerender(pill({ ...baseProps, canCreatePlatformTemplate: true, canSubmitProServiceQuote: true }));
    await openOverflow();
    expect(await screen.findByTestId('create-template-button')).toBeInTheDocument();
    expect(screen.getByTestId('request-pro-services-button')).toBeInTheDocument();
  });

  it('shows Saved ✓ for ~2s after a save completes', async () => {
    vi.useFakeTimers();
    const { rerender } = render(pill({ ...baseProps, dirty: true, saving: true }));
    rerender(pill({ ...baseProps, dirty: false, saving: false, draftVersionId: 'v2' }));
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Saved');
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Draft ahead of published');
    vi.useRealTimers();
  });

  it('shows the open flow name in the toolbar when provided', () => {
    render(pill({ ...baseProps, flow: { isActive: true, name: 'Webhook Echo Review' } }));
    const nameEl = screen.getByTestId('canvas-flow-name');
    expect(nameEl).toHaveTextContent('Webhook Echo Review');
    expect(nameEl).toHaveAttribute('title', 'Webhook Echo Review');
  });

  it('renders undo and redo buttons when editing and wires clicks', async () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const { rerender } = render(pill({ ...baseProps, canUndo: false, canRedo: false, onUndo, onRedo }));

    expect(screen.getByTestId('canvas-undo-button')).toBeDisabled();
    expect(screen.getByTestId('canvas-redo-button')).toBeDisabled();

    rerender(pill({ ...baseProps, canUndo: true, canRedo: true, onUndo, onRedo }));
    await userEvent.click(screen.getByTestId('canvas-undo-button'));
    await userEvent.click(screen.getByTestId('canvas-redo-button'));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(1);

    rerender(pill({ ...baseProps, isReadOnly: true, canUndo: true, canRedo: true, onUndo, onRedo }));
    expect(screen.queryByTestId('canvas-undo-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('canvas-redo-button')).not.toBeInTheDocument();
  });

  it('renders Tidy up button when editing and calls onTidyUp', async () => {
    const onTidyUp = vi.fn();
    const { rerender } = render(pill({ ...baseProps, onTidyUp, canTidyUp: false }));
    expect(screen.getByTestId('canvas-tidy-up-button')).toBeDisabled();

    rerender(pill({ ...baseProps, onTidyUp, canTidyUp: true }));
    await userEvent.click(screen.getByTestId('canvas-tidy-up-button'));
    expect(onTidyUp).toHaveBeenCalledTimes(1);

    rerender(pill({ ...baseProps, isReadOnly: true, onTidyUp, canTidyUp: true }));
    expect(screen.queryByTestId('canvas-tidy-up-button')).not.toBeInTheDocument();
  });

  it('overflow Run published opens webhook body dialog when flow has a webhook trigger', async () => {
    const user = userEvent.setup();
    mockManifests = new Map([
      [
        'generic.webhook_trigger',
        {
          componentId: 'generic.webhook_trigger',
          displayName: 'Webhook',
          kind: ComponentKindENUM.TRIGGER,
          webhookSignature: true,
          outputs: [],
        } as unknown as ComponentManifestDTO,
      ],
    ]);
    mockUseNodes.mockReturnValue([
      { id: 'wh-1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'generic.webhook_trigger' } },
    ]);
    render(pill({ ...baseProps, draftVersionId: 'v2', publishedVersionId: 'v1' }));

    await openOverflow();
    await user.click(await screen.findByTestId('run-published-item'));

    const dialog = await screen.findByRole('dialog', { name: /Webhook body for this run/i });
    const input = within(dialog).getByLabelText('Body of the webhook');
    await user.clear(input);
    await user.click(input);
    await user.paste('{"orderId":42}');
    await user.click(within(dialog).getByRole('button', { name: 'Run' }));

    await waitFor(() =>
      expect(runMutateAsync).toHaveBeenCalledWith({
        inputs: { 'wh-1': { body: { orderId: 42 }, headers: {}, query: {} } },
        mode: 'prod',
      }),
    );
  });

  describe('measured progressive collapse', () => {
    function setupMeasuredWidths(getHostWidth: () => number, widthForChild: (el: Element) => number) {
      const observers: Array<() => void> = [];
      const rafCallbacks: FrameRequestCallback[] = [];
      const origResizeObserver = globalThis.ResizeObserver;
      const origGetBoundingClientRect = Element.prototype.getBoundingClientRect;
      const origRaf = globalThis.requestAnimationFrame;
      globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      }) as typeof requestAnimationFrame;

      class MockResizeObserver {
        cb: ResizeObserverCallback;
        target: Element | null = null;
        constructor(cb: ResizeObserverCallback) {
          this.cb = cb;
          observers.push(() => {
            if (this.target) {
              this.cb(
                [{ target: this.target, contentRect: { width: getHostWidth() } as DOMRectReadOnly } as ResizeObserverEntry],
                this as unknown as ResizeObserver,
              );
            }
          });
        }
        observe(target: Element) {
          this.target = target;
        }
        unobserve() {}
        disconnect() {}
      }

      globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
      Element.prototype.getBoundingClientRect = function (this: Element) {
        if (this.firstElementChild?.getAttribute('data-testid') === 'pill-container') {
          const w = getHostWidth();
          return { x: 0, y: 0, left: 0, right: w, top: 0, bottom: 40, width: w, height: 40, toJSON: () => ({}) } as DOMRect;
        }
        const parent = this.parentElement;
        if (parent?.getAttribute('data-testid') === 'pill-container') {
          const w = widthForChild(this);
          return { x: 0, y: 0, left: 0, right: w, top: 2, bottom: 38, width: w, height: 36, toJSON: () => ({}) } as DOMRect;
        }
        return origGetBoundingClientRect.call(this);
      };

      const triggerResize = () => {
        act(() => {
          for (const notify of observers) notify();
          while (rafCallbacks.length > 0) rafCallbacks.shift()!(performance.now());
        });
      };

      const restore = () => {
        globalThis.ResizeObserver = origResizeObserver;
        Element.prototype.getBoundingClientRect = origGetBoundingClientRect;
        globalThis.requestAnimationFrame = origRaf;
      };

      return { triggerResize, restore };
    }

    function measureChildWidth(el: Element): number {
      const testId = el.getAttribute('data-testid');
      if (testId === 'canvas-flow-name') return 140;
      if (testId === 'test-run-button') return el.textContent?.trim() ? 90 : 32;
      if (testId === 'canvas-tidy-up-button') return 36;
      if (testId === 'assist-toggle-button') return 36;
      if (testId === 'auth-panel-toggle') return 36;
      if (testId === 'canvas-undo-button') return 36;
      if (testId === 'canvas-redo-button') return 36;
      if (testId === 'pill-status-chip') return el.textContent?.includes('Published') ? 105 : 40;
      if (testId === 'pill-divider') return 1;
      return 30;
    }

    const fullToolbarProps: CanvasToolbarPillProps = {
      ...baseProps,
      flow: { isActive: true, name: 'Order Sync Flow' },
      draftVersionId: 'v3',
      publishedVersionId: 'v3',
      draftVersionNumber: 3,
      publishedVersionNumber: 3,
      authSectionsPresent: true,
      canUndo: true,
      canRedo: true,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onTidyUp: vi.fn(),
      canTidyUp: true,
    };

    it('keeps Undo/Redo and status word visible when measured row fits inside 630px', () => {
      const hostWidth = 630;
      const harness = setupMeasuredWidths(
        () => hostWidth,
        (el) => (el.getAttribute('data-testid') === 'canvas-flow-name' ? 80 : 25),
      );
      try {
        render(pill(fullToolbarProps));
        harness.triggerResize();
        expect(screen.getByTestId('canvas-flow-name')).toBeVisible();
        expect(screen.getByTestId('canvas-undo-button')).toBeVisible();
        expect(screen.getByTestId('canvas-redo-button')).toBeVisible();
        expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('v3·Published');
      } finally {
        harness.restore();
      }
    });

    it('collapses controls in exact priority order as available width narrows', () => {
      let hostWidth = 1000;
      const harness = setupMeasuredWidths(() => hostWidth, (el) => {
        const isCompact = el.parentElement?.className.includes('gap-0 p-1') ?? false;
        const testId = el.getAttribute('data-testid');
        if (testId === 'pill-status-chip') return el.textContent?.includes('Published') ? 120 : 40;
        if (testId === 'canvas-flow-name') return 100;
        if (testId === 'test-run-button') return el.textContent?.trim() ? 100 : 32;
        const base = measureChildWidth(el);
        return isCompact && testId !== 'pill-divider' ? base - 4 : base;
      });

      const getVisibleChildCountWidth = () => {
        const container = screen.getByTestId('pill-container');
        let sum = 0;
        for (const child of Array.from(container.children)) {
          sum += child.getBoundingClientRect().width;
        }
        return sum;
      };

      try {
        render(pill(fullToolbarProps));
        harness.triggerResize();

        // Level 0: everything visible
        expect(screen.getByTestId('canvas-flow-name')).toBeInTheDocument();
        expect(screen.getByTestId('test-run-button')).toHaveTextContent('Run test');
        expect(screen.getByTestId('canvas-tidy-up-button')).toBeInTheDocument();
        expect(screen.getByTestId('assist-toggle-button')).toBeInTheDocument();
        expect(screen.getByTestId('auth-panel-toggle')).toBeInTheDocument();
        expect(screen.getByTestId('canvas-undo-button')).toBeInTheDocument();
        expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Published');

        // Level 1: flow name hides first
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.queryByTestId('canvas-flow-name')).not.toBeInTheDocument();
        expect(screen.getByTestId('test-run-button')).toHaveTextContent('Run test');
        expect(screen.getByTestId('canvas-tidy-up-button')).toBeInTheDocument();

        // Level 2: Test label hides (icon-only)
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.getByTestId('test-run-button').textContent?.trim()).toBe('');
        expect(screen.getByTestId('pill-container').className).toContain('p-1.5');
        expect(screen.getByTestId('canvas-tidy-up-button')).toBeInTheDocument();

        // Level 3: compact spacing
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.getByTestId('pill-container').className).toContain('gap-0 p-1');
        expect(screen.getByTestId('canvas-tidy-up-button')).toBeInTheDocument();

        // Level 4: Tidy up moves into overflow
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.queryByTestId('canvas-tidy-up-button')).not.toBeInTheDocument();
        expect(screen.getByTestId('assist-toggle-button')).toBeInTheDocument();

        // Level 5: Assist moves into overflow
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.queryByTestId('assist-toggle-button')).not.toBeInTheDocument();
        expect(screen.getByTestId('auth-panel-toggle')).toBeInTheDocument();

        // Level 6: Auth moves into overflow
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.queryByTestId('auth-panel-toggle')).not.toBeInTheDocument();
        expect(screen.getByTestId('canvas-undo-button')).toBeInTheDocument();

        // Level 7: Undo/Redo move into overflow
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.queryByTestId('canvas-undo-button')).not.toBeInTheDocument();
        expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Published');

        // Level 8: status word hides last, keeping version badge
        hostWidth = getVisibleChildCountWidth() - 5;
        harness.triggerResize();
        expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('v3');
        expect(screen.getByTestId('pill-status-chip')).not.toHaveTextContent('Published');
      } finally {
        harness.restore();
      }
    });

    it('applies hysteresis before restoring a collapsed control', () => {
      let hostWidth = 900;
      const harness = setupMeasuredWidths(() => hostWidth, measureChildWidth);
      try {
        render(pill(fullToolbarProps));
        harness.triggerResize();

        const container = screen.getByTestId('pill-container');
        let fullWidth = 0;
        for (const child of Array.from(container.children)) {
          fullWidth += child.getBoundingClientRect().width;
        }
        fullWidth = Math.ceil(fullWidth);

        // Shrink 1px below natural width -> flow name hides
        hostWidth = fullWidth - 1;
        harness.triggerResize();
        expect(screen.queryByTestId('canvas-flow-name')).not.toBeInTheDocument();

        // Grow back to exact natural width (< fullWidth + 16) -> stays collapsed (no flicker)
        hostWidth = fullWidth + 10;
        harness.triggerResize();
        expect(screen.queryByTestId('canvas-flow-name')).not.toBeInTheDocument();

        // Grow by >= 16px above required width -> restores flow name
        hostWidth = fullWidth + 16;
        harness.triggerResize();
        expect(screen.getByTestId('canvas-flow-name')).toBeInTheDocument();
      } finally {
        harness.restore();
      }
    });
  });
});
