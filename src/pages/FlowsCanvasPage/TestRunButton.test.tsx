import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { TestRunButton } from './TestRunButton';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import type { RunStatus, VertexStatus } from '@/lib/runStatus';

let mockNodes: Array<{ id: string; data: Record<string, unknown> }> = [];
let mockEdges: Array<{ id: string; source: string; target: string; sourceHandle?: string; targetHandle?: string }> = [];
vi.mock('@xyflow/react', () => ({
  useNodes: () => mockNodes,
  useEdges: () => mockEdges,
}));

const WEBHOOK_MANIFEST = {
  componentId: 'generic.webhook_trigger',
  vendor: 'generic',
  name: 'webhook_trigger',
  displayName: 'Webhook',
  kind: ComponentKindENUM.TRIGGER,
  webhookSignature: true,
  inputs: [],
  outputs: [
    { name: 'body', type: 'HANDLE' },
    { name: 'headers', type: 'HANDLE' },
    { name: 'query', type: 'HANDLE' },
  ],
} as unknown as ComponentManifestDTO;

const MANUAL_MANIFEST = {
  componentId: 'generic.manual_trigger',
  vendor: 'generic',
  name: 'manual_trigger',
  displayName: 'Manual trigger',
  kind: ComponentKindENUM.TRIGGER,
  inputs: [],
  outputs: [{ name: 'payload', type: 'HANDLE' }],
} as unknown as ComponentManifestDTO;

const SCHEDULE_MANIFEST = {
  componentId: 'generic.schedule_trigger',
  vendor: 'generic',
  name: 'schedule_trigger',
  displayName: 'Schedule',
  kind: ComponentKindENUM.TRIGGER,
  inputs: [],
  outputs: [{ name: 'triggeredAt', type: 'HANDLE' }],
} as unknown as ComponentManifestDTO;

const HTTP_MANIFEST = {
  componentId: 'generic.http',
  vendor: 'generic',
  name: 'http',
  displayName: 'HTTP Request',
  kind: ComponentKindENUM.ACTION,
  inputs: [],
  outputs: [{ name: 'body', type: 'HANDLE' }],
} as unknown as ComponentManifestDTO;

let mockManifests = new Map<string, ComponentManifestDTO>([
  ['generic.webhook_trigger', WEBHOOK_MANIFEST],
  ['generic.manual_trigger', MANUAL_MANIFEST],
  ['generic.schedule_trigger', SCHEDULE_MANIFEST],
  ['generic.http', HTTP_MANIFEST],
]);

vi.mock('./nodes/TranslatedManifestsContext', () => ({
  useTranslatedManifestsCtx: () => mockManifests,
}));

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
    mockEdges = [];
    mockManifests = new Map([
      ['generic.webhook_trigger', WEBHOOK_MANIFEST],
      ['generic.manual_trigger', MANUAL_MANIFEST],
      ['generic.schedule_trigger', SCHEDULE_MANIFEST],
      ['generic.http', HTTP_MANIFEST],
    ]);
    sessionStorage.clear();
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

  it('is disabled with an explanatory tooltip when the flow has no steps', () => {
    mockNodes = [];
    renderBtn();
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', 'Add at least one step to run a test.');
  });

  it('cannot be pressed again while it saves before the run (web-047-04)', async () => {
    mockNodes = [{ id: 'http-1', data: { componentId: 'generic.http' } }];
    postMock.mockResolvedValue({ data: { flowRunId: 'run-1' } });
    let saved!: (ok: boolean) => void;
    const onSave = vi.fn(() => new Promise<boolean>((resolve) => { saved = resolve; }));
    renderBtn({ dirty: true, onSave });
    const button = screen.getByTestId('test-run-button');
    await act(async () => { button.click(); });
    expect(button).toBeDisabled();
    await act(async () => { button.click(); });
    await act(async () => { saved(true); await Promise.resolve(); });
    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('can be pressed again after a save that failed', async () => {
    mockNodes = [{ id: 'http-1', data: { componentId: 'generic.http' } }];
    renderBtn({ dirty: true, onSave: vi.fn().mockResolvedValue(false) });
    await act(async () => { screen.getByTestId('test-run-button').click(); });
    expect(screen.getByTestId('test-run-button')).toBeEnabled();
    expect(postMock).not.toHaveBeenCalled();
  });

  it('runs immediately with {} without opening a dialog when the flow has no trigger', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-no-trigger' } });
    const onStarted = vi.fn();
    mockNodes = [{ id: 'http-1', data: { componentId: 'generic.http' } }];

    renderBtn({ onStarted });
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-no-trigger'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      { inputs: {}, mode: 'test', triggeredBy: 'MANUAL_UI' },
    );
  });

  it('wraps webhook trigger input (object and array bodies) and persists in sessionStorage only', async () => {
    postMock.mockResolvedValue({ data: { flowRunId: 'run-wh' } });
    const onStarted = vi.fn();
    mockNodes = [{ id: 'wh-1', data: { componentId: 'generic.webhook_trigger' } }];

    const { unmount } = renderBtn({ onStarted });
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/body of the webhook/i) as HTMLTextAreaElement;
    expect(textarea.value).toBe('{}');
    expect(postMock).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(postMock).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: '[1,2,3]' } });
    const submit = within(dialog).getByRole('button', { name: /run test/i });
    expect(submit).toBeEnabled();
    await act(async () => {
      submit.click();
    });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-wh'));
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      {
        inputs: { 'wh-1': { body: [1, 2, 3], headers: {}, query: {} } },
        mode: 'test',
        triggeredBy: 'MANUAL_UI',
      },
    );
    expect(sessionStorage.getItem(`kf_test_run_input:${defaultFlow.flowId}:wh-1`)).toBe('[1,2,3]');
    expect(localStorage.length).toBe(0);
    unmount();

    // Reopening reloads the last body from sessionStorage
    renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    expect((screen.getByLabelText(/body of the webhook/i) as HTMLTextAreaElement).value).toBe('[1,2,3]');
  });

  it('runs immediately with {} without opening a dialog for a manual trigger', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-manual-direct' } });
    const onStarted = vi.fn();
    mockNodes = [{ id: 'man-1', data: { componentId: 'generic.manual_trigger' } }];

    renderBtn({ onStarted });
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-manual-direct'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(postMock).toHaveBeenCalledWith(
      `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
      { inputs: {}, mode: 'test', triggeredBy: 'MANUAL_UI' },
    );
  });

  it('wraps non-webhook trigger input under the trigger vertex ID and requires a JSON object', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-sched' } });
    mockNodes = [{ id: 'sched-1', data: { componentId: 'generic.schedule_trigger' } }];

    renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/trigger input \(json\)/i);
    const submit = within(dialog).getByRole('button', { name: /run test/i });

    fireEvent.change(textarea, { target: { value: '{bad' } });
    expect(submit).toBeDisabled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/valid json/i);

    fireEvent.change(textarea, { target: { value: '[1,2]' } });
    expect(submit).toBeDisabled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/object/i);

    fireEvent.change(textarea, { target: { value: '{"hello":"world"}' } });
    expect(submit).toBeEnabled();
    await act(async () => {
      submit.click();
    });

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
        {
          inputs: { 'sched-1': { hello: 'world' } },
          mode: 'test',
          triggeredBy: 'MANUAL_UI',
        },
      ),
    );
  });

  it('lets the user pick among multiple triggers and wraps under the chosen trigger', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-multi' } });
    mockNodes = [
      { id: 'wh-1', data: { componentId: 'generic.webhook_trigger' } },
      { id: 'sched-2', data: { componentId: 'generic.schedule_trigger' } },
    ];

    renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    const dialog = screen.getByRole('dialog');
    const select = within(dialog).getByLabelText(/^trigger$/i);
    fireEvent.change(select, { target: { value: 'sched-2' } });

    const textarea = within(dialog).getByLabelText(/trigger input \(json\)/i);
    fireEvent.change(textarea, { target: { value: '{"picked":true}' } });
    await act(async () => {
      within(dialog).getByRole('button', { name: /run test/i }).click();
    });

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
        {
          inputs: { 'sched-2': { picked: true } },
          mode: 'test',
          triggeredBy: 'MANUAL_UI',
        },
      ),
    );
  });

  it('seeds from a Data Mapper sample only when connected directly to the trigger body output', async () => {
    mockNodes = [
      { id: 'wh-1', data: { componentId: 'generic.webhook_trigger' } },
      { id: 'http-1', data: { componentId: 'generic.http' } },
      {
        id: 'dm-1',
        data: {
          componentId: 'core.data-mapper',
          config: { source: { kind: 'sample', data: { name: 'World', amount: 42 } } },
        },
      },
    ];

    // Downstream of another step: MUST NOT seed
    mockEdges = [
      { id: 'e-1', source: 'http-1', target: 'dm-1', sourceHandle: 'body', targetHandle: 'source' },
    ];
    const { unmount: unmount1 } = renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    expect((screen.getByLabelText(/body of the webhook/i) as HTMLTextAreaElement).value).toBe('{}');
    unmount1();

    // Connected to webhook headers instead of body: MUST NOT seed
    mockEdges = [
      { id: 'e-2', source: 'wh-1', target: 'dm-1', sourceHandle: 'headers', targetHandle: 'source' },
    ];
    const { unmount: unmount2 } = renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    expect((screen.getByLabelText(/body of the webhook/i) as HTMLTextAreaElement).value).toBe('{}');
    unmount2();

    // Connected directly to webhook body: MUST seed
    mockEdges = [
      { id: 'e-3', source: 'wh-1', target: 'dm-1', sourceHandle: 'body', targetHandle: 'source' },
    ];
    renderBtn();
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });
    expect((screen.getByLabelText(/body of the webhook/i) as HTMLTextAreaElement).value).toBe(
      JSON.stringify({ name: 'World', amount: 42 }, null, 2),
    );
  });

  it('is disabled when flow.isActive is false', () => {
    renderBtn({ flow: { ...defaultFlow, isActive: false } });
    expect(screen.getByTestId('test-run-button')).toBeDisabled();
  });

  it('is disabled when canExecute is true but canEdit is false', () => {
    renderBtn({ canEdit: false });
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toMatch(/permission|execute/i);
  });

  it('is disabled when canEdit is true but canExecute is false', () => {
    renderBtn({ canExecute: false });
    expect(screen.getByTestId('test-run-button')).toBeDisabled();
  });

  it('is disabled while a run is already in flight', () => {
    renderBtn({}, 'running');
    const btn = screen.getByTestId('test-run-button');
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toMatch(/in flight/i);
  });

  it('dirty: saves first, then opens the dialog for a webhook flow before running', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });
    mockNodes = [{ id: 'wh-1', data: { componentId: 'generic.webhook_trigger' } }];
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
      { inputs: { 'wh-1': { body: {}, headers: {}, query: {} } }, mode: 'test', triggeredBy: 'MANUAL_UI' },
    );
  });

  it('dirty: when onSave resolves false, the test run does NOT fire', async () => {
    mockNodes = [{ id: 'http-1', data: { componentId: 'generic.http' } }];
    const onSave = vi.fn().mockResolvedValue(false);
    const onStarted = vi.fn();

    renderBtn({ dirty: true, onSave, onStarted });
    await act(async () => {
      screen.getByTestId('test-run-button').click();
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(postMock).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
  });

  it('opens the typed-inputs dialog when a flow_input_trigger with fields is present', async () => {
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
