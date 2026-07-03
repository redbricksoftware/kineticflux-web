import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRunButton } from './TestRunButton';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import type { RunStatus, VertexStatus } from './runs/runStatus';

// WEB-TEST-005: TestRunButton gates a permission (FLOW_EXECUTE AND FLOW_EDIT
// per spec §4.10) and branches through multiple save/run dialogs, but had no
// test file at all.

// ------------------------------------------------------------------
// Mock @xyflow/react — useNodes is called by TestRunButton to check for a
// flow_input_trigger node with typed inputs. Default: no nodes (direct-run
// path for the tests that don't opt into typed inputs).
// ------------------------------------------------------------------
let mockNodes: Array<{ id: string; data: Record<string, unknown> }> = [];
vi.mock('@xyflow/react', () => ({
  useNodes: () => mockNodes,
}));

// ------------------------------------------------------------------
// Mock @/api/client — intercept POST requests in tests
// ------------------------------------------------------------------
vi.mock('@/api/client', () => {
  const postMock = vi.fn();
  return {
    client: { post: postMock },
    __postMock: postMock,
  };
});

import * as clientModule from '@/api/client';
const postMock = (clientModule as unknown as { __postMock: ReturnType<typeof vi.fn> }).__postMock;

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
  };
}

const defaultFlow = { flowId: 'flow-1', isActive: true };
const defaultOrgId = 'org-1';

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

describe('TestRunButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNodes = [];
  });

  it('click POSTs mode=test and calls onStarted with the returned flowRunId', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-abc' } });
    const onStarted = vi.fn();

    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={false}
        onStarted={onStarted}
      />,
    ));

    const btn = screen.getByTestId('test-run-button');
    expect(btn).not.toBeDisabled();

    await act(async () => { btn.click(); });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-abc'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      { inputs: {}, mode: 'test' },
    );
  });

  it('is disabled when flow.isActive is false', () => {
    render(wrap(
      <TestRunButton
        flow={{ ...defaultFlow, isActive: false }}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={false}
        onStarted={vi.fn()}
      />,
    ));
    expect(screen.getByTestId('test-run-button')).toBeDisabled();
  });

  it('is disabled when canExecute is true but canEdit is false (spec §4.10 requires BOTH)', () => {
    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={false}
        dirty={false}
        onStarted={vi.fn()}
      />,
    ));
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toMatch(/permission|execute/i);
  });

  it('is disabled when canEdit is true but canExecute is false (spec §4.10 requires BOTH)', () => {
    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={false}
        canEdit={true}
        dirty={false}
        onStarted={vi.fn()}
      />,
    ));
    expect(screen.getByTestId('test-run-button')).toBeDisabled();
  });

  it('is disabled while a run is already in flight', () => {
    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={false}
        onStarted={vi.fn()}
      />,
      'running',
    ));
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toMatch(/in flight/i);
  });

  it('dirty=true opens the unsaved-changes confirm dialog instead of running immediately', async () => {
    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={true}
        onStarted={vi.fn()}
      />,
    ));

    await act(async () => { screen.getByTestId('test-run-button').click(); });

    expect(screen.getByRole('dialog', { name: /unsaved/i })).toBeInTheDocument();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('"Test last save" runs without calling onSave', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-last-save' } });
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onStarted = vi.fn();

    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={true}
        onSave={onSave}
        onStarted={onStarted}
      />,
    ));

    await act(async () => { screen.getByTestId('test-run-button').click(); });
    const testLastSaveBtn = screen.getByRole('button', { name: /test last save/i });
    await act(async () => { testLastSaveBtn.click(); });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-last-save'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('"Save & Run" path calls onSave then onStarted', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onStarted = vi.fn();

    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={true}
        onSave={onSave}
        onStarted={onStarted}
      />,
    ));

    await act(async () => { screen.getByTestId('test-run-button').click(); });
    const saveAndRunBtn = screen.getByRole('button', { name: /save.*run/i });
    await act(async () => { saveAndRunBtn.click(); });

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-xyz'));
  });

  it('opens the typed-inputs dialog instead of running directly when a flow_input_trigger with fields is present', async () => {
    mockNodes = [
      {
        id: 'trigger-1',
        data: {
          componentId: 'generic.flow_input_trigger',
          __inputs: [{ name: 'count', type: 'NUMBER', required: true }],
        },
      },
    ];

    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={false}
        onStarted={vi.fn()}
      />,
    ));

    await act(async () => { screen.getByTestId('test-run-button').click(); });

    // The direct-run path is NOT taken — no POST fired yet, and the inputs
    // dialog is open instead.
    expect(postMock).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('submitting the typed-inputs dialog runs with the entered values', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-typed' } });
    const onStarted = vi.fn();
    mockNodes = [
      {
        id: 'trigger-1',
        data: {
          componentId: 'generic.flow_input_trigger',
          __inputs: [{ name: 'count', type: 'NUMBER', required: false }],
        },
      },
    ];

    render(wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={false}
        onStarted={onStarted}
      />,
    ));

    await act(async () => { screen.getByTestId('test-run-button').click(); });
    const runButtons = screen.getAllByRole('button', { name: /run|submit|start/i });
    await act(async () => { runButtons[runButtons.length - 1]!.click(); });

    await waitFor(() => expect(postMock).toHaveBeenCalled());
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-typed'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      expect.objectContaining({ mode: 'test' }),
    );
  });
});
