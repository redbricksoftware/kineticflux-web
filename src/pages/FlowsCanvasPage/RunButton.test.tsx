import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { RunButton } from './RunButton';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import { flowInterfaceQueryKey } from '@/api/flows/useFlowInterface';
import type { RunStatus, VertexStatus } from '@/lib/runStatus';

// ------------------------------------------------------------------
// Mock @xyflow/react — useNodes is called by RunButton to check for
// a flow_input_trigger node with typed inputs and webhook triggers.
// Default: no nodes/edges (keeps existing direct-enqueue behavior).
// ------------------------------------------------------------------
vi.mock('@xyflow/react', () => ({
  useNodes: vi.fn(() => []),
  useEdges: vi.fn(() => []),
}));

const webhookManifest = {
  componentId: 'generic.webhook_trigger',
  displayName: 'Webhook',
  kind: ComponentKindENUM.TRIGGER,
  webhookSignature: true,
  outputs: [{ name: 'body', displayName: 'Body', type: 'HANDLE' }],
} as unknown as ComponentManifestDTO;
let mockManifests = new Map<string, ComponentManifestDTO>();

vi.mock('./nodes/TranslatedManifestsContext', () => ({
  useTranslatedManifestsCtx: () => mockManifests,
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
import { useNodes, useEdges } from '@xyflow/react';
import userEvent from '@testing-library/user-event';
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
    postMock.mockReset();
    getMock.mockReset().mockRejectedValue(new Error('FLOW_NOT_CALLABLE'));
    mockManifests = new Map();
    vi.mocked(useNodes).mockReturnValue([]);
    vi.mocked(useEdges).mockReturnValue([]);
    sessionStorage.clear();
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

  it('is disabled with "Publish first" tooltip when no published version exists', () => {
    render(wrap(
      <RunButton
        flow={defaultFlow}
        orgId={defaultOrgId}
        canExecute={true}
        dirty={false}
        publishedVersionId={null}
        onStarted={vi.fn()}
      />,
    ));

    const btn = screen.getByTestId('run-button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', 'Publish first to run this flow.');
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
  });

  it('says that the published version runs without the changes, and offers no save that would seem to include them (web-046-05)', async () => {
    postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-xyz' } });
    const onStarted = vi.fn();
    render(wrap(<RunButton {...baseProps} dirty onStarted={onStarted} />));

    await act(async () => { screen.getByTestId('run-button').click(); });
    const dialog = screen.getByRole('dialog', { name: /unsaved changes/i });
    expect(dialog).toHaveTextContent('Your edits on the canvas are not part of this run, even if you save them. To include them, save, then publish, then run.');
    expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument();
    expect(postMock).not.toHaveBeenCalled();

    await act(async () => { screen.getByRole('button', { name: 'Run published version' }).click(); });
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-xyz'));
    expect(postMock).toHaveBeenCalledWith(expect.stringContaining('/runs'), { inputs: {}, mode: 'prod' });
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

  describe('webhook flow dialog', () => {
    const webhookNode = {
      id: 'wh-1',
      type: 'component',
      position: { x: 0, y: 0 },
      data: { componentId: 'generic.webhook_trigger' },
    };

    beforeEach(() => {
      mockManifests = new Map([['generic.webhook_trigger', webhookManifest]]);
      vi.mocked(useNodes).mockReturnValue([webhookNode]);
      vi.mocked(useEdges).mockReturnValue([]);
    });

    it('prefills last received webhook body and sends edited JSON on Run', async () => {
      const user = userEvent.setup();
      getMock.mockImplementation((url: string) => {
        if (url.includes('/latest-output')) {
          return Promise.resolve({
            data: {
              output: { body: { dueDate: '2026-06-01' }, headers: {}, query: {} },
              flowRunId: 'run-prev',
              capturedAt: '2026-06-01T00:00:00.000Z',
            },
          });
        }
        return Promise.reject(new Error('FLOW_NOT_CALLABLE'));
      });
      postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-wh-1' } });
      const onStarted = vi.fn();

      render(wrap(<RunButton {...baseProps} onStarted={onStarted} />));
      await user.click(screen.getByTestId('run-button'));

      const input = await screen.findByLabelText('Body of the webhook');
      await waitFor(() => expect(input).toHaveValue(JSON.stringify({ dueDate: '2026-06-01' }, null, 2)));

      await user.clear(input);
      await user.click(input);
      await user.paste('{"dueDate":"2026-07-01"}');
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run' }));

      await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-wh-1'));
      expect(postMock).toHaveBeenCalledWith(
        `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
        {
          inputs: { 'wh-1': { body: { dueDate: '2026-07-01' }, headers: {}, query: {} } },
          mode: 'prod',
        },
      );
    });

    it('Send empty posts empty inputs without blocking', async () => {
      const user = userEvent.setup();
      getMock.mockImplementation((url: string) => {
        if (url.includes('/latest-output')) {
          return Promise.resolve({ data: { output: null, flowRunId: null, capturedAt: null } });
        }
        return Promise.reject(new Error('FLOW_NOT_CALLABLE'));
      });
      postMock.mockResolvedValueOnce({ data: { flowRunId: 'run-empty' } });
      const onStarted = vi.fn();

      render(wrap(<RunButton {...baseProps} onStarted={onStarted} />));
      await user.click(screen.getByTestId('run-button'));

      expect(await screen.findByRole('dialog', { name: /Webhook body for this run/i })).toBeInTheDocument();
      await user.click(screen.getByTestId('webhook-send-empty-button'));

      await waitFor(() => expect(onStarted).toHaveBeenCalledWith('run-empty'));
      expect(postMock).toHaveBeenCalledWith(
        `/organizations/${defaultOrgId}/flows/${defaultFlow.flowId}/runs`,
        { inputs: {}, mode: 'prod' },
      );
    });

    it('falls back to connected mapper sample when latest-output is null', async () => {
      const user = userEvent.setup();
      const mapperNode = {
        id: 'dm-1',
        type: 'component',
        position: { x: 200, y: 0 },
        data: {
          componentId: 'core.data-mapper',
          config: { source: { kind: 'sample', data: { customer: 'Ada' } } },
        },
      };
      vi.mocked(useNodes).mockReturnValue([webhookNode, mapperNode]);
      vi.mocked(useEdges).mockReturnValue([
        { id: 'e1', source: 'wh-1', sourceHandle: 'body', target: 'dm-1', targetHandle: 'source' },
      ]);
      getMock.mockImplementation((url: string) => {
        if (url.includes('/latest-output')) {
          return Promise.resolve({ data: { output: null, flowRunId: null, capturedAt: null } });
        }
        return Promise.reject(new Error('FLOW_NOT_CALLABLE'));
      });

      render(wrap(<RunButton {...baseProps} />));
      await user.click(screen.getByTestId('run-button'));

      const input = await screen.findByLabelText('Body of the webhook');
      expect(input).toHaveValue(JSON.stringify({ customer: 'Ada' }, null, 2));
    });

    it('does not overwrite user edits when latest-output resolves late', async () => {
      const user = userEvent.setup();
      let resolveLatest!: (v: unknown) => void;
      getMock.mockImplementation((url: string) => {
        if (url.includes('/latest-output')) {
          return new Promise((resolve) => {
            resolveLatest = resolve;
          });
        }
        return Promise.reject(new Error('FLOW_NOT_CALLABLE'));
      });

      render(wrap(<RunButton {...baseProps} />));
      await user.click(screen.getByTestId('run-button'));

      const input = await screen.findByLabelText('Body of the webhook');
      await user.clear(input);
      await user.click(input);
      await user.paste('{"mine":true}');

      await act(async () => {
        resolveLatest({ data: { output: { body: { old: true } }, flowRunId: 'r1', capturedAt: '2026-06-01T00:00:00Z' } });
      });

      expect(input).toHaveValue('{"mine":true}');
    });
  });
});
