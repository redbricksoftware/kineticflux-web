import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Edge, Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { axiosResponse } from '@/test/axiosResponse';
import { RunNodeStatusContext } from './RunEventsContext';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { RunInspectorPanel, VertexStatusDot } from './RunInspectorPanel';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));
import { client } from '@/api/client';

const manifest: ComponentManifestDTO = {
  componentId: 'http.request',
  vendor: 'http',
  name: 'request',
  displayName: 'HTTP Request',
  description: '',
  icon: 'globe',
  category: 'OTHER',
  kind: 'ACTION',
  version: 1,
  outputs: [],
  inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }],
} as unknown as ComponentManifestDTO;

function renderWithCtx(ctx: RunEventsState, ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunNodeStatusContext.Provider value={ctx}>{ui}</RunNodeStatusContext.Provider>
    </QueryClientProvider>,
  );
}

describe('RunInspectorPanel', () => {
  beforeEach(() => {
    vi.mocked(client.get).mockReset();
  });

  it('renders the SSE error summary on failure', () => {
    const ctx: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ url: 'https://x' }}
        manifest={manifest}
        edges={[]}
        sseError={{ errorType: 'TimeoutError', code: null, message: 'Read timeout after 30s', retryable: false, userMessage: 'Not repeated automatically.' }}
        outputSummary={undefined}
      />
    ));
    expect(screen.getByText('TimeoutError')).toBeInTheDocument();
    expect(screen.getByText(/Read timeout after 30s/)).toBeInTheDocument();
    expect(screen.getByText('Not repeated automatically.')).toBeInTheDocument();
  });

  it('redacts a secret in the message and in the userMessage', () => {
    const ctx: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    const secret = 'https://api.example.com/v1?api_key=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
    const { container } = renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{}}
        manifest={manifest}
        edges={[]}
        sseError={{ errorType: 'X', code: null, message: `GET ${secret}`, retryable: false, userMessage: `Check ${secret}` }}
        outputSummary={undefined}
      />
    ));
    expect(container).toHaveTextContent(/GET .*\[redacted\].*Check .*\[redacted\]/);
    expect(container).not.toHaveTextContent('sk-ant-api03');
  });

  it('shows a userMessage that only repeats the message once', () => {
    const ctx: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{}}
        manifest={manifest}
        edges={[]}
        sseError={{ errorType: 'X', code: null, message: 'Card declined', retryable: false, userMessage: 'Card declined' }}
        outputSummary={undefined}
      />
    ));
    expect(screen.getAllByText('Card declined')).toHaveLength(1);
  });

  it('shows inputs in the snapshot — value rows by default', () => {
    const ctx: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ url: 'https://x' }}
        manifest={manifest}
        edges={[]}
        sseError={{ errorType: 'X', code: null, message: 'Y', retryable: false, userMessage: null }}
        outputSummary={undefined}
      />
    ));
    expect(screen.getByText('URL')).toBeInTheDocument();
    expect(screen.getByText('https://x')).toBeInTheDocument();
  });

  it('auto-fetches the full output when summary size <= 8192', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ output: { hello: 'world' } }));
    const ctx: RunEventsState = {
      runStatus: 'succeeded',
      vertexStatus: new Map([['v-1', 'built']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ url: 'https://x' }}
        manifest={manifest}
        edges={[]}
        sseError={undefined}
        outputSummary={{ keys: ['hello'], size: 4012 }}
      />
    ));
    await act(async () => { await Promise.resolve(); });
    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/runs/fr-1/vertices/v-1/output',
    );
  });

  it('shows a Load button when summary size > 8192 and fetches on click', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ output: { big: true } }));
    const ctx: RunEventsState = {
      runStatus: 'succeeded',
      vertexStatus: new Map([['v-1', 'built']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ url: 'https://x' }}
        manifest={manifest}
        edges={[]}
        sseError={undefined}
        outputSummary={{ keys: ['big'], size: 100_000 }}
      />
    ));
    expect(client.get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /load full output/i }));
    await act(async () => { await Promise.resolve(); });
    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/runs/fr-1/vertices/v-1/output',
    );
  });

  it('waits for the end of the run with the output, which svc does not have before, and then reads it (web-046-03)', async () => {
    vi.mocked(client.get).mockResolvedValue(axiosResponse({ output: { total: 3 } }));
    const ctx = (runStatus: RunEventsState['runStatus']): RunEventsState => ({
      runStatus, vertexStatus: new Map([['v-1', 'built']]), vertexErrors: new Map(), vertexOutputSummaries: new Map(),
      lastEventId: null, contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (runStatus: RunEventsState['runStatus'], size: number) => (
      <QueryClientProvider client={qc}>
        <RunNodeStatusContext.Provider value={ctx(runStatus)}>
          <RunInspectorPanel orgId="org-1" flowRunId="fr-1" nodeId="v-1" nodeData={{}} manifest={manifest} edges={[]} sseError={undefined} outputSummary={{ keys: ['total'], size }} />
        </RunNodeStatusContext.Provider>
      </QueryClientProvider>
    );
    const { rerender } = render(ui('running', 100_000));
    expect(screen.queryByRole('button', { name: /load full output/i })).not.toBeInTheDocument();
    rerender(ui('running', 10));
    expect(screen.getByText('Available when the run finishes.')).toBeInTheDocument();
    expect(client.get).not.toHaveBeenCalled();
    rerender(ui('succeeded', 10));
    expect(await screen.findByText(/total/, { selector: '[data-testid="run-inspector-panel"] section:last-child *:not(.text-\\[10px\\])' })).toBeInTheDocument();
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('opens an upstream-output modal when an upstream pill is clicked', async () => {
    vi.mocked(client.get).mockResolvedValue(
      axiosResponse({ output: { body: { hello: 'world' }, headers: {} } }),
    );

    const manifestWithUpstream = {
      ...manifest,
      inputs: [
        { type: InputTypeENUM.HANDLE, name: 'body', displayName: 'Body', accepts: 'json' },
      ],
    } as ComponentManifestDTO;

    const edges: Edge[] = [
      { id: 'e1', source: 'webhook-1', sourceHandle: 'body', target: 'v-1', targetHandle: 'body' },
    ];
    const nodes: Node[] = [
      { id: 'webhook-1', position: { x: 0, y: 0 }, data: { componentId: 'kineticflux/webhook' }, type: 'component' },
      { id: 'v-1', position: { x: 0, y: 0 }, data: { componentId: 'http.request' }, type: 'component' },
    ];
    const webhookManifest = {
      ...manifest,
      componentId: 'kineticflux/webhook',
      displayName: 'Webhook',
    } as ComponentManifestDTO;
    const manifestsById = new Map([
      ['kineticflux/webhook', webhookManifest],
      ['http.request', manifest],
    ]);

    const ctx: RunEventsState = {
      runStatus: 'succeeded',
      vertexStatus: new Map([['v-1', 'built'], ['webhook-1', 'built']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };

    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{}}
        manifest={manifestWithUpstream}
        edges={edges}
        nodes={nodes}
        manifestsById={manifestsById}
        sseError={undefined}
        outputSummary={undefined}
      />
    ));

    const pill = screen.getByTestId('upstream-pill-body');
    expect(pill.tagName).toBe('BUTTON');
    fireEvent.click(pill);

    expect(screen.getByTestId('output-preview-modal')).toBeInTheDocument();
    expect(screen.getByText('Webhook')).toBeInTheDocument();
    expect(screen.getByText('webhook-1')).toBeInTheDocument();

    await act(async () => { await Promise.resolve(); });
    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/runs/fr-1/vertices/webhook-1/output',
    );
  });

  it('renders the upstream pill as a static span when nodes/manifestsById are not provided', () => {
    const manifestWithUpstream = {
      ...manifest,
      inputs: [
        { type: InputTypeENUM.HANDLE, name: 'body', displayName: 'Body', accepts: 'json' },
      ],
    } as ComponentManifestDTO;
    const edges: Edge[] = [
      { id: 'e1', source: 'webhook-1', sourceHandle: 'body', target: 'v-1', targetHandle: 'body' },
    ];
    const ctx: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{}}
        manifest={manifestWithUpstream}
        edges={edges}
        sseError={{ errorType: 'X', code: null, message: 'Y', retryable: false, userMessage: null }}
        outputSummary={undefined}
      />
    ));
    const pill = screen.getByText(/↳ from webhook-1\.body/);
    expect(pill.tagName).toBe('SPAN');
  });

  it('fetches /error when the run is terminal-failed and renders stack only when details.vertexId matches', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({
      error: {
        type: 'ComponentExecutionError',
        message: 'boom',
        stack: 'at httpRequest:1\nat run',
        details: { vertexId: 'v-1', componentType: 'http_request' },
      },
    }));
    const ctx: RunEventsState = {
      runStatus: 'failed',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ url: 'https://x' }}
        manifest={manifest}
        edges={[]}
        sseError={{ errorType: 'ComponentExecutionError', code: null, message: 'boom', retryable: false, userMessage: null }}
        outputSummary={undefined}
      />
    ));
    await act(async () => { await Promise.resolve(); });
    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/fr-1/error');
    expect(await screen.findByText(/at httpRequest:1/)).toBeInTheDocument();
  });

  it('shows upstream node and connector instance display names instead of raw IDs', async () => {
    vi.mocked(client.get).mockImplementation(async (url) => {
      if (url === '/organizations/org-1/connectors') {
        return axiosResponse([
          { connectorInstanceId: 'ci-uuid-1234', name: 'Public HTTP (No Auth)', connectorVendor: 'generic_http' },
        ]);
      }
      return axiosResponse({});
    });
    const httpManifest = {
      ...manifest,
      inputs: [
        { type: InputTypeENUM.HANDLE, name: 'body', displayName: 'Body' },
        { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'connectorInstanceId', displayName: 'Connection' },
      ],
    } as unknown as ComponentManifestDTO;
    const mapperManifest = {
      ...manifest,
      componentId: 'core.data-mapper',
      displayName: 'Data Mapper',
    } as unknown as ComponentManifestDTO;
    const nodes: Node[] = [
      { id: '70ff568a-4cb1-457e-b641-361b271cc4cd', position: { x: 0, y: 0 }, data: { componentId: 'core.data-mapper' } },
    ];
    const edges: Edge[] = [
      { id: 'e-1', source: '70ff568a-4cb1-457e-b641-361b271cc4cd', sourceHandle: 'result', target: 'v-1', targetHandle: 'body' },
    ];
    const manifestsById = new Map([['core.data-mapper', mapperManifest]]);
    const ctx: RunEventsState = {
      runStatus: 'failed',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [], loopProgress: new Map(), logs: [], connectionStatus: 'connected',
    };
    renderWithCtx(ctx, (
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ connectorInstanceId: 'ci-uuid-1234' }}
        manifest={httpManifest}
        edges={edges}
        nodes={nodes}
        manifestsById={manifestsById}
        sseError={undefined}
        outputSummary={undefined}
      />
    ));

    expect(await screen.findByText('Public HTTP (No Auth)')).toBeInTheDocument();
    expect(screen.getByText(/Data Mapper\.result/)).toBeInTheDocument();
    expect(screen.queryByText(/ci-uuid-1234/)).not.toBeInTheDocument();
    expect(screen.queryByText(/70ff568a-4cb1-457e-b641-361b271cc4cd/)).not.toBeInTheDocument();
  });

  it('formats mapper JS error message while keeping raw text in Raw error details', () => {
    const raw =
      "runMapping: $.dueDate → $.dueDate: runPipeline: step 1 (JS) failed: cannot read property 'slice' of undefined";
    const ctx: RunEventsState = {
      runStatus: 'failed',
      vertexStatus: new Map([['v-1', 'failed']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [],
      loopProgress: new Map(),
      logs: [],
      connectionStatus: 'connected',
    };
    renderWithCtx(
      ctx,
      <RunInspectorPanel
        orgId="org-1"
        flowRunId="fr-1"
        nodeId="v-1"
        nodeData={{ label: 'Data Mapper' }}
        manifest={manifest}
        edges={[]}
        sseError={{ errorType: 'Error', code: null, message: raw, retryable: false, userMessage: null }}
        outputSummary={undefined}
      />,
    );

    expect(
      screen.getByText("Data Mapper, field dueDate: cannot read property 'slice' of undefined. The value was empty."),
    ).toBeInTheDocument();
    expect(screen.getByText('Raw error details')).toBeInTheDocument();
    expect(screen.getByText(raw)).toBeInTheDocument();
  });
});

describe('VertexStatusDot', () => {
  // WEB-ARCH-002: 'cached' must get its OWN dedicated color, not silently
  // fall through to the shared 'bg-muted' default that 'pending' and
  // 'skipped' both use — otherwise a reused vertex is visually
  // indistinguishable from a vertex that never ran at all, defeating the
  // point of the dedicated status. Pinned against the fallback color
  // directly (not just "differs from building") so a future refactor that
  // reintroduces the fallback for 'cached' fails this test even though it
  // would still differ from 'building'.
  it('renders its own dedicated color, not the shared pending/skipped fallback', () => {
    const { unmount: unmountCached } = render(<VertexStatusDot status="cached" />);
    const cachedColorClass = screen.getByLabelText('Cached').querySelector('span')?.className;
    unmountCached();

    const { unmount: unmountPending } = render(<VertexStatusDot status="pending" />);
    const fallbackColorClass = screen.getByLabelText('Pending').querySelector('span')?.className;
    unmountPending();

    render(<VertexStatusDot status="building" />);
    const buildingColorClass = screen.getByLabelText('Building').querySelector('span')?.className;

    expect(cachedColorClass).toBeTruthy();
    expect(cachedColorClass).not.toBe(fallbackColorClass);
    expect(cachedColorClass).not.toBe(buildingColorClass);
  });
});
