import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactFlowProvider, type Edge, type Node } from '@xyflow/react';
import { createInstance } from 'i18next';
import { MemoryRouter } from 'react-router';
import { I18nextProvider } from 'react-i18next';
import { ComponentCategoryENUM, ComponentKindENUM, FlowIoTypeENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import frCanvas from '@/i18n/resources/fr/canvas.json';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { componentsQueryKey } from '@/hooks/useComponentManifests';
import { TranslatedManifestsProvider } from './nodes/TranslatedManifestsContext';
import { NodeEditorPanel } from './NodeEditorPanel';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div />,
}));
vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));
// Deterministic connector instances so the connector_toolset bespoke panel
// renders its vendor/connection/action controls without a network round-trip.
vi.mock('../../api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({
    data: [
      {
        connectorInstanceId: 'ci-1',
        name: 'Acme Slack',
        connectorVendor: 'slack',
        connectorId: 'conn-1',
        organizationId: 'org-1',
      },
    ],
  }),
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
  connectionStatus: 'connected',
};

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof NodeEditorPanel>> = {},
  ctx: RunEventsState = idleCtx,
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      {/* ReactFlowProvider: the flow_return bespoke panel calls useNodes(). */}
      <ReactFlowProvider>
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
      </ReactFlowProvider>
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

  it('shows the settings of the Data Mapper, whose manifest has no advanced field (web-038-03)', () => {
    const onChange = vi.fn();
    const mapper = { ...manifest, componentId: 'core.data-mapper', name: 'data-mapper', inputs: [
      { type: InputTypeENUM.HANDLE, name: 'source', displayName: 'Source', accepts: 'X' },
      { type: InputTypeENUM.DATA_MAPPER_CONFIG, name: 'config', displayName: 'Config' },
      { type: InputTypeENUM.HANDLE, name: 'llm', displayName: 'LLM', accepts: 'X', advanced: true },
    ] } as typeof manifest;
    const view = renderPanel({ manifest: mapper, onChange });
    fireEvent.click(screen.getByRole('button', { name: /Advanced/i }));
    fireEvent.change(screen.getAllByRole('combobox')[0]!, { target: { value: 'wrapInArray' } });
    expect(onChange).toHaveBeenCalledWith('config', expect.objectContaining({ outputMode: 'wrapInArray', mappings: [] }));
    view.unmount();
    renderPanel({ manifest: mapper, readOnly: true });
    fireEvent.click(screen.getByRole('button', { name: /Advanced/i }));
    expect(screen.getAllByRole('combobox')[0]).toBeDisabled();
  });

  it('takes no change of any field when it is read-only (web-042-05, web-043-07, web-044-07)', () => {
    renderPanel({ readOnly: true });
    expect(screen.getByRole('textbox')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Advanced/i }));
    for (const field of [...screen.queryAllByRole('textbox'), ...screen.queryAllByRole('combobox')]) expect(field).toBeDisabled();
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

// ── Bespoke config-panel fixtures (nodeeditorpa-1-1 / 1-4) ─────────────────

function makeManifest(partial: Partial<ComponentManifestDTO>): ComponentManifestDTO {
  return {
    componentId: `${partial.vendor ?? 'generic'}.${partial.name ?? 'x'}`,
    vendor: 'generic',
    name: 'x',
    displayName: 'X',
    description: '',
    icon: 'plug',
    category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION,
    version: 1,
    changelog: [],
    inputs: [],
    outputs: [],
    ...partial,
  } as ComponentManifestDTO;
}

const connectorToolsetManifest = makeManifest({
  vendor: 'generic',
  name: 'connector_toolset',
  displayName: 'Agent Toolset',
});
// vendor 'slack' + a selected action so the vendor/connection selects, the
// action checkbox, and the per-action nameOverride input all render.
const connectorToolsetData = {
  vendor: 'slack',
  connectorInstanceId: 'ci-1',
  actions: [{ componentName: 'post_message' }],
};
const connectorToolsetManifestsById = new Map<string, ComponentManifestDTO>([
  [
    'slack.post_message',
    makeManifest({
      vendor: 'slack',
      name: 'post_message',
      displayName: 'Post Message',
      toolEligible: true,
      mutating: true,
    }),
  ],
]);

const flowInputTriggerManifest = makeManifest({ vendor: 'generic', name: 'flow_input_trigger', displayName: 'Flow Input' });
const flowReturnManifest = makeManifest({ vendor: 'generic', name: 'flow_return', displayName: 'Flow Return' });
const llmManifest = makeManifest({ vendor: 'generic', name: 'llm', displayName: 'LLM' });

const flowIoData = {
  __inputs: [{ name: 'foo', type: FlowIoTypeENUM.STRING, required: false }],
  __outputs: [] as unknown[],
};

// ── nodeeditorpa-1-4: each node type routes to its bespoke ConfigTab branch ─

describe('NodeEditorPanel — bespoke config-panel routing (nodeeditorpa-1-4)', () => {
  it('routes connector_toolset nodes to ConnectorToolsetConfigPanel', () => {
    renderPanel({
      manifest: connectorToolsetManifest,
      nodeData: connectorToolsetData,
      manifestsById: connectorToolsetManifestsById,
    });
    // "Connector" / "Actions to expose" are labels unique to the toolset panel.
    expect(screen.getByText('Connector')).toBeInTheDocument();
    expect(screen.getByText('Actions to expose')).toBeInTheDocument();
  });

  it('routes flow_input_trigger nodes to FlowInputTriggerConfigPanel', () => {
    renderPanel({ manifest: flowInputTriggerManifest, nodeData: { __inputs: [], __outputs: [] } });
    expect(screen.getByText('Inputs')).toBeInTheDocument();
    expect(screen.getByText('Outputs')).toBeInTheDocument();
  });

  it('routes flow_return nodes to FlowReturnConfigPanel', () => {
    renderPanel({ manifest: flowReturnManifest, nodeData: {} });
    expect(screen.getByText(/Wire each declared output/)).toBeInTheDocument();
  });

  it('routes llm nodes to LlmModelSourceConfigPanel', () => {
    renderPanel({ manifest: llmManifest, nodeData: {} });
    expect(screen.getByTestId('llm-tier-version-pin')).toBeInTheDocument();
  });
});

// ── nodeeditorpa-1-1: readOnly must disable the bespoke panels' controls ────

describe('NodeEditorPanel — readOnly disables bespoke config controls (nodeeditorpa-1-1)', () => {
  it('disables every ConnectorToolsetConfigPanel control when readOnly', () => {
    renderPanel({
      manifest: connectorToolsetManifest,
      nodeData: connectorToolsetData,
      manifestsById: connectorToolsetManifestsById,
      readOnly: true,
    });
    for (const select of screen.getAllByRole('combobox')) expect(select).toBeDisabled();
    for (const cb of screen.getAllByRole('checkbox')) expect(cb).toBeDisabled();
    expect(screen.getByPlaceholderText(/Tool name/i)).toBeDisabled();
  });

  it('leaves ConnectorToolsetConfigPanel controls editable when not readOnly (mutation control)', () => {
    renderPanel({
      manifest: connectorToolsetManifest,
      nodeData: connectorToolsetData,
      manifestsById: connectorToolsetManifestsById,
    });
    expect(screen.getAllByRole('combobox')[0]).toBeEnabled();
    expect(screen.getAllByRole('checkbox')[0]).toBeEnabled();
    expect(screen.getByPlaceholderText(/Tool name/i)).toBeEnabled();
  });

  it('disables FlowInputTriggerConfigPanel field-editor controls when readOnly', () => {
    renderPanel({ manifest: flowInputTriggerManifest, nodeData: flowIoData, readOnly: true });
    expect(screen.getByTestId('flow-io-name-0')).toBeDisabled();
    for (const add of screen.getAllByTestId('flow-io-add-field')) expect(add).toBeDisabled();
  });

  it('leaves FlowInputTriggerConfigPanel controls editable when not readOnly (mutation control)', () => {
    renderPanel({ manifest: flowInputTriggerManifest, nodeData: flowIoData });
    expect(screen.getByTestId('flow-io-name-0')).toBeEnabled();
    expect(screen.getAllByTestId('flow-io-add-field')[0]).toBeEnabled();
  });
});

// ── nodeeditorpa-1-2: initialTab re-selects on an explicit change only ──────

describe('NodeEditorPanel — initialTab sync (nodeeditorpa-1-2)', () => {
  const runCtx: RunEventsState = { ...idleCtx, vertexStatus: new Map([['n1', 'built']]) };

  function panelWithInitialTab(qc: QueryClient, initialTab?: 'config' | 'advanced' | 'output') {
    return (
      <QueryClientProvider client={qc}>
        <ReactFlowProvider>
          <RunNodeStatusContext.Provider value={runCtx}>
            <NodeEditorPanel
              orgId="org-1"
              flowRunId="fr-1"
              nodeId="n1"
              nodeData={{}}
              manifest={manifest}
              edges={[]}
              sseError={undefined}
              outputSummary={{ keys: ['x'], size: 100 }}
              initialTab={initialTab}
              onClose={vi.fn()}
              onChange={vi.fn()}
            />
          </RunNodeStatusContext.Provider>
        </ReactFlowProvider>
      </QueryClientProvider>
    );
  }

  it('re-selects Output when initialTab changes on an already-open (non-remounted) node', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(panelWithInitialTab(qc, undefined));
    // Config tab is active by default → the config form's "URL" field is shown.
    expect(screen.getByText('URL')).toBeInTheDocument();
    // Parent jumps to Output on the SAME node (key unchanged → no remount).
    rerender(panelWithInitialTab(qc, 'output'));
    // Output tab is now active → config-only content is gone.
    expect(screen.queryByText('URL')).not.toBeInTheDocument();
  });

  it('does not reset a manual tab pick on an unrelated re-render', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(panelWithInitialTab(qc, 'output'));
    // Opens on Output (config "URL" not shown).
    expect(screen.queryByText('URL')).not.toBeInTheDocument();
    // User manually switches to Config.
    fireEvent.click(screen.getByRole('button', { name: /config/i }));
    expect(screen.getByText('URL')).toBeInTheDocument();
    // Unrelated re-render with the SAME initialTab must NOT snap back to Output.
    rerender(panelWithInitialTab(qc, 'output'));
    expect(screen.getByText('URL')).toBeInTheDocument();
  });
});

// ── nodeeditorpa-1-3: the wired-from fallback label is translated ───────────

describe('NodeEditorPanel — wired-from input label (nodeeditorpa-1-3)', () => {
  const wiredEdges: Edge[] = [
    { id: 'e1', source: 'up1', target: 'n1', sourceHandle: 'out', targetHandle: 'url' },
  ];

  it('shows the "(another node)" fallback when upstream nodes are not supplied', () => {
    renderPanel({ edges: wiredEdges });
    expect(screen.getByText('from (another node).out')).toBeInTheDocument();
  });

  it('shows the resolved upstream displayName when nodes + manifests are supplied', () => {
    const nodes: Node[] = [
      { id: 'up1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'x.up' } },
    ];
    renderPanel({
      edges: wiredEdges,
      nodes,
      manifestsById: new Map([['x.up', makeManifest({ vendor: 'x', name: 'up', displayName: 'Upstream Co' })]]),
    });
    expect(screen.getByText('from Upstream Co.out')).toBeInTheDocument();
  });

  it('shows the texts of the components in the language of the user (web-916-05)', async () => {
    const up = makeManifest({ vendor: 'x', name: 'up', displayName: 'Upstream Co' });
    const step: ComponentManifestDTO = { ...manifest, inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL', info: 'Where to send it.' }, { type: InputTypeENUM.STRING, name: 'note', displayName: 'Note' }] };
    const frI18n = createInstance();
    void frI18n.init({
      lng: 'fr',
      fallbackLng: 'fr',
      ns: ['canvas', 'components', 'template-picker'],
      defaultNS: 'canvas',
      resources: { fr: { canvas: frCanvas, 'template-picker': {}, components: { 'Test Component': 'Composant', 'Upstream Co': 'En amont', Note: 'Remarque' } } },
      interpolation: { escapeValue: false },
      initAsync: false,
      react: { useSuspense: false },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(componentsQueryKey('org-1'), [up, step]);
    render(
      <QueryClientProvider client={qc}>
        <ReactFlowProvider>
          <I18nextProvider i18n={frI18n}>
            <RunNodeStatusContext.Provider value={idleCtx}>
              <MemoryRouter>
              <TranslatedManifestsProvider orgId="org-1">
                <NodeEditorPanel
                  orgId="org-1"
                  flowRunId={null}
                  nodeId="n1"
                  nodeData={{}}
                  manifest={step}
                  edges={wiredEdges}
                  nodes={[{ id: 'up1', position: { x: 0, y: 0 }, data: { componentId: 'x.up' } }]}
                  manifestsById={new Map([['x.up', up], ['x.y', step]])}
                  sseError={undefined}
                  outputSummary={undefined}
                  onClose={vi.fn()}
                  onChange={vi.fn()}
                />
              </TranslatedManifestsProvider>
              </MemoryRouter>
            </RunNodeStatusContext.Provider>
          </I18nextProvider>
        </ReactFlowProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText('Composant')).toBeInTheDocument();
    expect(screen.getByText('Remarque')).toBeInTheDocument();
    expect(screen.getByText('de En amont.out')).toBeInTheDocument();
  });

  it('routes the fallback through t() — fr locale renders the French copy, not the English literal', () => {
    // Fresh fr instance so the assertion distinguishes t('input.anotherNode')
    // (→ "(un autre nœud)") from a hardcoded English literal (which would stay
    // "(another node)" under any locale). Isolated via I18nextProvider — no
    // mutation of the global test singleton.
    const frI18n = createInstance();
    void frI18n.init({
      lng: 'fr',
      fallbackLng: 'fr',
      ns: ['canvas', 'template-picker'],
      defaultNS: 'canvas',
      resources: { fr: { canvas: frCanvas, 'template-picker': {} } },
      interpolation: { escapeValue: false },
      initAsync: false,
      react: { useSuspense: false },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ReactFlowProvider>
          <I18nextProvider i18n={frI18n}>
            <RunNodeStatusContext.Provider value={idleCtx}>
              <NodeEditorPanel
                orgId="org-1"
                flowRunId={null}
                nodeId="n1"
                nodeData={{}}
                manifest={manifest}
                edges={wiredEdges}
                sseError={undefined}
                outputSummary={undefined}
                onClose={vi.fn()}
                onChange={vi.fn()}
              />
            </RunNodeStatusContext.Provider>
          </I18nextProvider>
        </ReactFlowProvider>
      </QueryClientProvider>,
    );
    // fr: input.connectedFrom = "de {{label}}.{{handle}}", input.anotherNode = "(un autre nœud)".
    expect(screen.getByText('de (un autre nœud).out')).toBeInTheDocument();
  });
});

describe('NodeEditorPanel — editable step connection picker', () => {
  it('renders an editable combobox with No connection (public address) first and calls onAssignVertex', () => {
    const onAssignVertex = vi.fn();
    const manifest: ComponentManifestDTO = {
      componentId: 'generic.http_request',
      vendor: 'generic_http',
      name: 'http_request',
      displayName: 'HTTP Request',
      description: 'HTTP',
      icon: 'Globe',
      category: ComponentCategoryENUM.CONNECTOR,
      kind: ComponentKindENUM.ACTION,
      version: 10,
      changelog: [],
      inputs: [
        {
          name: 'connectorInstanceId',
          displayName: 'Connection (optional)',
          type: InputTypeENUM.CONNECTOR_INSTANCE,
          vendor: 'generic_http',
          required: false,
        },
      ],
      outputs: [],
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ReactFlowProvider>
            <RunNodeStatusContext.Provider value={idleCtx}>
              <NodeEditorPanel
                orgId="org-1"
                flowRunId={null}
                nodeId="n-http"
                nodeData={{}}
                manifest={manifest}
                edges={[]}
                sseError={undefined}
                outputSummary={undefined}
                onClose={vi.fn()}
                onChange={vi.fn()}
                onAssignVertex={onAssignVertex}
                focusInput={{ name: 'connectorInstanceId', token: 1 }}
              />
            </RunNodeStatusContext.Provider>
          </ReactFlowProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const combo = screen.getByRole('combobox', { name: 'Connection (optional)' });
    expect(combo).toHaveFocus();
    expect(screen.getByTestId('connector-instance-combobox-empty-option')).toHaveTextContent(
      'No connection (public address)',
    );
    fireEvent.keyDown(combo, { key: 'Enter' });
    expect(onAssignVertex).toHaveBeenCalledWith('generic_http', 'n-http', '');
    expect(combo).toHaveValue('No connection (public address)');
  });
});
