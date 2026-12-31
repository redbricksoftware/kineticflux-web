import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRunButton } from './TestRunButton';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import type { RunStatus, VertexStatus } from '@/lib/runStatus';

// WEB-TEST-005: TestRunButton gates a permission (FLOW_EXECUTE AND FLOW_EDIT
// per spec §4.10). Since the adaptive pill toolbar (2026-07-10), the dirty
// path no longer opens an "unsaved changes" confirm dialog — the button is
// labeled "Save and test", and clicking it saves then runs directly.

// ------------------------------------------------------------------
// Mock @xyflow/react — useNodes is called (via useFlowTypedInputs) by
// TestRunButton to check for a flow_input_trigger node with typed inputs.
// Default: no nodes (direct-run path for tests that don't opt into typed inputs).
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
    connectionStatus: 'connected' as const,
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

function renderBtn(
  props: Partial<React.ComponentProps<typeof TestRunButton>> = {},
  runStatus: RunStatus = 'idle',
) {
  return render(
    wrap(
      <TestRunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        canEdit={true}
        dirty={false}
        onStarted={vi.fn()}
        {...props}
      />,
      runStatus,
    ),
  );
}

describe('TestRunButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNodes = [];
    localStorage.clear();
  });

  it('renders "Run test" when clean and "Save and test" when dirty', () => {
    const { rerender } = renderBtn({ dirty: false });
    expect(screen.getByTestId('test-run-button')).toHaveTextContent('Run test');

    rerender(
      wrap(
        <TestRunButton
          flow={defaultFlow}
          orgId={defaultOrgId}
          canExecute={true}
          canEdit={true}
          dirty={true}
          onStarted={vi.fn()}
        />,
      ),
    );
    expect(screen.getByTestId('test-run-button')).toHaveTextContent('Save and test');
  });

  it('cannot be pressed again while it saves before the run (web-047-04)', async () => {
    postMock.mockResolvedValue({ data: { flowRunId: 'run-1' } });
    let saved!: (ok: boolean) => void;
    const onSave = vi.fn(() => new Promise<boolean>((resolve) => { saved = resolve; }));
    renderBtn({ dirty: true, onSave });
    const button = screen.getByTestId('test-run-button');
    await act(async () => { button.click(); });
    expect(button).toBeDisabled();
    await act(async () => { button.click(); });
    await act(async () => { saved(true); await Promise.resolve(); });
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      within(dialog).getByRole('button', { name: /run test/i }).click();
    });
    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('can be pressed again after a save that failed', async () => {
    renderBtn({ dirty: true, onSave: vi.fn().mockResolvedValue(false) });
    await act(async () => { screen.getByTestId('test-run-button').click(); });
    expect(screen.getByTestId('test-run-button')).toBeEnabled();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('opens the JSON test dialog seeded with {} and POSTs mode=test with triggeredBy=MANUAL_UI', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-abc' } });
    const onStarted = vi.fn();

    renderBtn({ onStarted });

    const btn = screen.getByTestId('test-run-button');
    expect(btn).not.toBeDisabled();

    await act(async () => {
      btn.click();
    });

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/input \(json\)/i) as HTMLTextAreaElement;
    expect(textarea.value).toBe('{}');
    expect(postMock).not.toHaveBeenCalled();

    // Pressing Enter inside the JSON box must not start the run.
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(postMock).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: '{"hello":"world"}' } });
    await act(async () => {
      within(dialog).getByRole('button', { name: /run test/i }).click();
    });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-abc'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      { inputs: { hello: 'world' }, mode: 'test', triggeredBy: 'MANUAL_UI' },
    );
    expect(localStorage.getItem(`kf_test_run_input:${defaultFlow.flowId}`)).toBe('{"hello":"world"}');
  });

  it('seeds the JSON dialog from a Data Mapper sample, falling back to last used input', async () => {
    localStorage.setItem(`kf_test_run_input:${defaultFlow.flowId}`, '{"from":"storage"}');
    mockNodes = [
      {
        id: 'dm-1',
        data: {
          componentId: 'core.data-mapper',
          config: { source: { kind: 'sample', data: { name: 'World', amount: 42 } } },
        },
      },
    ];

    const { unmount } = renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    expect((screen.getByLabelText(/input \(json\)/i) as HTMLTextAreaElement).value).toBe(
      JSON.stringify({ name: 'World', amount: 42 }, null, 2),
    );
    unmount();

    mockNodes = [];
    renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    expect((screen.getByLabelText(/input \(json\)/i) as HTMLTextAreaElement).value).toBe('{"from":"storage"}');
  });

  it('validates JSON and requires an object before enabling Run test', async () => {
    renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/input \(json\)/i);
    const submit = within(dialog).getByRole('button', { name: /run test/i });

    fireEvent.change(textarea, { target: { value: '{bad' } });
    expect(submit).toBeDisabled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/valid json/i);

    fireEvent.change(textarea, { target: { value: '[1,2]' } });
    expect(submit).toBeDisabled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/object/i);
  });

  it('is disabled when flow.isActive is false', () => {
    renderBtn({ flow: { ...defaultFlow, isActive: false } });
    expect(screen.getByTestId('test-run-button')).toBeDisabled();
  });

  it('is disabled when canExecute is true but canEdit is false (spec §4.10 requires BOTH)', () => {
    renderBtn({ canEdit: false });
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toMatch(/permission|execute/i);
  });

  it('is disabled when canEdit is true but canExecute is false (spec §4.10 requires BOTH)', () => {
    renderBtn({ canExecute: false });
    expect(screen.getByTestId('test-run-button')).toBeDisabled();
  });

  it('is disabled while a run is already in flight', () => {
    renderBtn({}, 'running');
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toMatch(/in flight/i);
  });

  it('dirty: saves first, then opens the test input dialog before starting the run', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });
    const onSave = vi.fn().mockResolvedValue(true);
    const onStarted = vi.fn();

    renderBtn({ dirty: true, onSave, onStarted });

    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole('dialog');
    expect(postMock).not.toHaveBeenCalled();
    await act(async () => {
      within(dialog).getByRole('button', { name: /run test/i }).click();
    });
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-xyz'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      { inputs: {}, mode: 'test', triggeredBy: 'MANUAL_UI' },
    );
  });

  // WEB-BUG-003 regression guard: a failed save must block the run — the
  // test-run POST must never fire against the stale last-saved graph.
  it('dirty: when onSave resolves false (save failed), the test run does NOT fire', async () => {
    const onSave = vi.fn().mockResolvedValue(false);
    const onStarted = vi.fn();

    renderBtn({ dirty: true, onSave, onStarted });

    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    expect(onSave).toHaveBeenCalledTimes(1);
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
  it('clean (dirty=false): run dialog submits without calling onSave', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-clean' } });
    const onSave = vi.fn().mockResolvedValue(true);
    const onStarted = vi.fn();

    renderBtn({ dirty: false, onSave, onStarted });

    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    await act(async () => {
      within(screen.getByRole('dialog')).getByRole('button', { name: /run test/i }).click();
    });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-clean'));
    expect(onSave).not.toHaveBeenCalled();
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

    renderBtn({ dirty: false });

    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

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

    renderBtn({ dirty: false, onStarted });

    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    const runButtons = screen.getAllByRole('button', { name: /run|submit|start/i });
    await act(async () => {
      runButtons[runButtons.length - 1]!.click();
    });

    await waitFor(() => expect(postMock).toHaveBeenCalled());
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-typed'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      expect.objectContaining({ mode: 'test', triggeredBy: 'MANUAL_UI' }),
    );
  });
});
