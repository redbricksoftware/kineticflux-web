import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { NodeEditorPanel } from './NodeEditorPanel';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div />,
}));
vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

const manifest: ComponentManifestDTO = {
  componentId: 'x.y',
  vendor: 'x',
  name: 'y',
  displayName: 'Test Component',
  description: '',
  icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,

  changelog: [],
  outputs: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' },
    { type: InputTypeENUM.STRING, name: 'token', displayName: 'Token', advanced: true },
  ],
};

const idleCtx: RunEventsState = {
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  lastEventId: null,
  contentBlocks: [], loopProgress: new Map(),
  logs: [],
};

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof NodeEditorPanel>> = {},
  ctx: RunEventsState = idleCtx,
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunNodeStatusContext.Provider value={ctx}>
        <NodeEditorPanel
          orgId="org-1"
          flowRunId={null}
          nodeId="n1"
          nodeData={{}}
          manifest={manifest}
          edges={[]}
          sseError={undefined}
          outputSummary={undefined}
          onClose={vi.fn()}
          onChange={vi.fn()}
          {...overrides}
        />
      </RunNodeStatusContext.Provider>
    </QueryClientProvider>,
  );
}

describe('NodeEditorPanel', () => {
  it('renders the manifest displayName and nodeId in the header', () => {
    renderPanel();
    expect(screen.getByText('Test Component')).toBeInTheDocument();
    expect(screen.getByText('n1')).toBeInTheDocument();
  });

  it('shows Config tab content by default', () => {
    renderPanel();
    expect(screen.getByText('URL')).toBeInTheDocument();
    expect(screen.queryByText('Token')).not.toBeInTheDocument();
  });

  it('shows Advanced tab when manifest has advanced inputs and switches to it on click', () => {
    renderPanel();
    const advancedBtn = screen.getByRole('button', { name: /Advanced/i });
    fireEvent.click(advancedBtn);
    expect(screen.getByText('Token')).toBeInTheDocument();
  });

  it('hides the Advanced tab when manifest has no advanced inputs', () => {
    renderPanel({
      manifest: {
        ...manifest,
        inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }],
      },
    });
    expect(screen.queryByRole('button', { name: /Advanced/i })).toBeNull();
  });

  it('hides the Output tab when there is no active run', () => {
    renderPanel({ flowRunId: null });
    expect(screen.queryByRole('button', { name: /Output/ })).toBeNull();
  });

  it('shows the Output tab when there is an active run + vertex has built status', () => {
    const ctx: RunEventsState = {
      ...idleCtx,
      vertexStatus: new Map([['n1', 'built']]),
    };
    renderPanel(
      { flowRunId: 'fr-1', outputSummary: { keys: ['x'], size: 100 } },
      ctx,
    );
    expect(screen.getByRole('button', { name: /Output/ })).toBeInTheDocument();
  });

  it('honors initialTab when provided', () => {
    const ctx: RunEventsState = {
      ...idleCtx,
      vertexStatus: new Map([['n1', 'failed']]),
    };
    renderPanel(
      {
        flowRunId: 'fr-1',
        sseError: { errorType: 'BoomError', code: null, message: 'kaboom', retryable: false, userMessage: null },
        initialTab: 'output',
      },
      ctx,
    );
    expect(screen.getByText('BoomError')).toBeInTheDocument();
  });

  it('calls onClose when the × button is clicked', () => {
    const onClose = vi.fn();
    renderPanel({ onClose });
    fireEvent.click(screen.getByRole('button', { name: /close editor/i }));
    expect(onClose).toHaveBeenCalled();
  });

  // Regression: NodeEditorPanel used to hardcode `triggerId: nodeId` when
  // building placeholders, so the rendered webhook URL/curl used the canvas
  // vertexId instead of the real Trigger.triggerId. The public ingress
  // endpoint looks up by triggerId, so posting with the vertexId returned
  // 401 NOT_FOUND. The panel now shares useNodePlaceholders with
  // ComponentNode and resolves triggerId via useFlowTriggers.
  it('substitutes {{triggerId}} with the resolved Trigger.triggerId, not the vertexId', async () => {
    const { client } = await import('@/api/client');
    vi.mocked(client.get).mockResolvedValue({
      data: [{ triggerId: 'T-real-uuidv7', vertexId: 'n1', flowId: 'F-real' }],
    } as unknown as Awaited<ReturnType<typeof client.get>>);

    const webhookManifest: ComponentManifestDTO = {
      ...manifest,
      componentId: 'generic.webhook_trigger',
      name: 'webhook_trigger',
      inputs: [
        {
          type: InputTypeENUM.STRING,
          name: 'endpointUrl',
          displayName: 'Endpoint URL',
          readOnly: true,
          value: 'http://api/webhooks/{{flowId}}/{{triggerId}}',
        },
      ],
    };

    renderPanel({ flowId: 'F-real', nodeId: 'n1', manifest: webhookManifest });

    // Wait for useFlowTriggers to resolve and the panel to re-render.
    const url = await screen.findByDisplayValue(
      'http://api/webhooks/F-real/T-real-uuidv7',
    );
    expect(url).toBeInTheDocument();
    // Negative: vertexId must NOT appear in the URL position — that was the bug.
    expect(
      screen.queryByDisplayValue('http://api/webhooks/F-real/n1'),
    ).toBeNull();
  });
});
