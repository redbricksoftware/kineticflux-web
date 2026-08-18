import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RunButton } from './RunButton';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import { flowInterfaceQueryKey } from '@/api/flows/useFlowInterface';
import type { RunStatus, VertexStatus } from '@/lib/runStatus';

// ------------------------------------------------------------------
// Mock @xyflow/react — useNodes is called by RunButton to check for
// a flow_input_trigger node with typed inputs. Default: no nodes
// (keeps existing direct-enqueue behavior for all current tests).
// ------------------------------------------------------------------
vi.mock('@xyflow/react', () => ({
  useNodes: vi.fn(() => []),
}));

// ------------------------------------------------------------------
// Mock @/api/client — intercept POST (run trigger) and GET (flow interface,
// via usePublishedRunInputFields -> useFlowInterface) requests in tests.
// Default GET rejection mirrors the common case (flow has no typed
// interface / 422 FLOW_NOT_CALLABLE) so existing tests keep exercising the
// canvas-node fallback path unchanged.
// ------------------------------------------------------------------
vi.mock('@/api/client', () => {
  const postMock = vi.fn();
  const getMock = vi.fn().mockRejectedValue(new Error('FLOW_NOT_CALLABLE'));
  return {
    client: { post: postMock, get: getMock },
    __postMock: postMock,
    __getMock: getMock,
  };
});

import * as clientModule from '@/api/client';
const postMock = (clientModule as unknown as { __postMock: ReturnType<typeof vi.fn> }).__postMock;
const getMock = (clientModule as unknown as { __getMock: ReturnType<typeof vi.fn> }).__getMock;

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

function makeRunStatus(runStatus: RunStatus) {
  return {
    runStatus,
    vertexStatus: new Map<string, VertexStatus>(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    lastEventId: null,
    contentBlocks: [],
    loopProgress: new Map(),
    logs: [],
    connectionStatus: 'connected' as const,
  };
}

const defaultFlow = { flowId: 'flow-1', isActive: true };
const defaultOrgId = 'org-1';
const defaultPublishedVersionId = 'version-1';

const baseProps = {
  flow: defaultFlow,
  orgId: defaultOrgId,
  canExecute: true,
  dirty: false,
  publishedVersionId: defaultPublishedVersionId,
  onStarted: vi.fn(),
};

function wrap(ui: React.ReactNode, runStatus: RunStatus = 'idle') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <RunNodeStatusContext.Provider value={makeRunStatus(runStatus)}>
        {ui}
      </RunNodeStatusContext.Provider>
    </QueryClientProvider>
  );
}

// ------------------------------------------------------------------
// Tests
// ------------------------------------------------------------------

describe('RunButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('click POSTs and calls onStarted with returned flowRunId', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-abc' } });
    const onStarted = vi.fn();

    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={false}
        publishedVersionId={defaultPublishedVersionId}
        onStarted={onStarted}
      />,
      'idle',
    ));

    const btn = screen.getByTestId('run-button');
    expect(btn).not.toBeDisabled();

    await act(async () => { btn.click(); });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-abc'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      { inputs: {}, mode: 'prod' },
    );
  });

  it('is disabled when flow.isActive is false', () => {
    render(wrap(
      <RunButton
        flow={{ ...defaultFlow, isActive: false }}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={false}
        publishedVersionId={defaultPublishedVersionId}
        onStarted={vi.fn()}
      />,
    ));

    const btn = screen.getByTestId('run-button');
    expect(btn).toBeDisabled();
    // canvas.testRun.disabled.inactive
    expect(btn.getAttribute('title')).toMatch(/disabled|enable it to run/i);
  });

  it('is disabled when run is already in flight', () => {
    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={false}
        publishedVersionId={defaultPublishedVersionId}
        onStarted={vi.fn()}
      />,
      'running',
    ));

    const btn = screen.getByTestId('run-button');
    expect(btn).toBeDisabled();
    // canvas.testRun.disabled.inFlight
    expect(btn.getAttribute('title')).toMatch(/in flight/i);
  });

  it('is disabled when canExecute is false', () => {
    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={false}
        dirty={false}
        publishedVersionId={defaultPublishedVersionId}
        onStarted={vi.fn()}
      />,
    ));

    const btn = screen.getByTestId('run-button');
    expect(btn).toBeDisabled();
    // canvas.testRun.disabled.noPermission
    expect(btn.getAttribute('title')).toMatch(/permission|execute/i);
  });

  it('dirty=true opens confirm dialog with "unsaved changes" text', async () => {
    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={true}
        publishedVersionId={defaultPublishedVersionId}
        onStarted={vi.fn()}
      />,
    ));

    const btn = screen.getByTestId('run-button');
    await act(async () => { btn.click(); });

    // The dialog element carries aria-label="Save before running"; accessible name
    // from aria-labelledby (the DialogTitle) takes priority in the DOM name
    // computation, so we query by the title text that aria-labelledby points to.
    expect(screen.getByRole('dialog', { name: /unsaved changes/i })).toBeInTheDocument();
    expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();
  });

  it('Save & Run path: calls onSave then onStarted', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });
    const onSave = vi.fn().mockResolvedValue(true);
    const onStarted = vi.fn();

    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={true}
        publishedVersionId={defaultPublishedVersionId}
        onSave={onSave}
        onStarted={onStarted}
      />,
    ));

    // Open the dialog
    const btn = screen.getByTestId('run-button');
    await act(async () => { btn.click(); });

    expect(screen.getByRole('dialog', { name: /unsaved changes/i })).toBeInTheDocument();

    // Click Save & Run (canvas.testRun.saveAndRun = "Save & test run")
    const saveAndRunBtn = screen.getByRole('button', { name: /save.*run/i });
    await act(async () => { saveAndRunBtn.click(); });

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-xyz'));

    // Dialog should be closed
    expect(screen.queryByRole('dialog', { name: 'Save before running' })).not.toBeInTheDocument();
  });

  // WEB-BUG-003 regression guard: a failed save must block the run — the
  // run POST must never fire against the stale last-saved graph.
  it('Save & Run path: when onSave resolves false (save failed), the run does NOT fire', async () => {
    const onSave = vi.fn().mockResolvedValue(false);
    const onStarted = vi.fn();

    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={true}
        publishedVersionId={defaultPublishedVersionId}
        onSave={onSave}
        onStarted={onStarted}
      />,
    ));

    const btn = screen.getByTestId('run-button');
    await act(async () => { btn.click(); });

    const saveAndRunBtn = screen.getByRole('button', { name: /save.*run/i });
    await act(async () => { saveAndRunBtn.click(); });

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    // Race-guard (mirrors VertexRunButton.test.tsx): give any (incorrect)
    // fire-through a tick to happen before asserting, so this test would
    // actually fail if the gate regressed instead of racing past it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(postMock).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
  });

  // WEB-BUG-003: the already-clean path never calls onSave — nothing to
  // save, so the run must proceed directly (not conflated with a save
  // failure).
  it('dirty=false: run fires directly without calling onSave', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-clean' } });
    const onSave = vi.fn().mockResolvedValue(true);
    const onStarted = vi.fn();

    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={false}
        publishedVersionId={defaultPublishedVersionId}
        onSave={onSave}
        onStarted={onStarted}
      />,
    ));

    await act(async () => { screen.getByTestId('run-button').click(); });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-clean'));
    expect(onSave).not.toHaveBeenCalled();
  });

  // FLOWIO-TYPES-FU (g): RunButton always runs mode:'prod', matching
  // getVersionInterface's publishedVersionId-first resolution — so it prefers
  // svc's normalized interface (which canonicalizes legacy alias-cased field
  // types on read) over the live canvas node's raw __inputs (empty here,
  // since @xyflow/react's useNodes is mocked to return []).
  it('opens the inputs dialog with network-derived fields once the interface fetch resolves', async () => {
    getMock.mockResolvedValueOnce({
      data: {
        callable: true,
        inputs: [{ name: 'assignee', type: 'STRING', required: true }],
        outputs: [],
        hash: 'h',
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <RunNodeStatusContext.Provider value={makeRunStatus('idle')}>
          <RunButton {...baseProps} />
        </RunNodeStatusContext.Provider>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(qc.getQueryState(flowInterfaceQueryKey(defaultOrgId, defaultFlow.flowId))?.status).toBe('success'),
    );

    await act(async () => { screen.getByTestId('run-button').click(); });

    expect(screen.getByTestId('run-input-assignee')).toBeInTheDocument();
  });

  it('appearance=quiet renders the ghost skin, cta (default) the accent skin', () => {
    const { rerender } = render(wrap(<RunButton {...baseProps} />));
    expect(screen.getByTestId('run-button').className).toContain('bg-emerald-600');
    rerender(wrap(<RunButton {...baseProps} appearance="quiet" />));
    expect(screen.getByTestId('run-button').className).not.toContain('bg-emerald-600');
  });
});
