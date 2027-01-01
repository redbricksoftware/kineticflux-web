import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider } from '@xyflow/react';
import type { Edge, Node } from '@xyflow/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { useState, type ReactNode } from 'react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentNode } from './ComponentNode';
import { RunNodeStatusContext } from '../runs/RunEventsContext';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CanvasRunControlsContext } from './CanvasRunControlsContext';
import type { CanvasRunControls } from './CanvasRunControlsContext';
import { IncomingByInputProvider } from './IncomingByInputContext';
import { PublishFailedContext } from '../publishFailedContext';
import type { PublishFailedCtxValue } from '../publishFailedContext';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import type { VertexStatus } from '@/lib/runStatus';

const fakeManifest: ComponentManifestDTO = {
  componentId: 'adp.adp_api_request', vendor: 'adp', name: 'adp_api_request',
  displayName: 'ADP API Request', description: 'Call ADP APIs', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.HANDLE, name: 'tools', displayName: 'Tools', accepts: 'Tool[]' },
    { type: InputTypeENUM.STRING, name: 'token_url', displayName: 'Token URL' },
  ],
  outputs: [{ type: 'HANDLE', name: 'connection', displayName: 'Conn', handleType: 'ADPConnection' }],
};

const fakeManifestWithAdvanced: ComponentManifestDTO = {
  ...fakeManifest,
  componentId: 'adp.adp_api_request_adv',
  inputs: [
    ...fakeManifest.inputs,
    { type: InputTypeENUM.STRING, name: 'advanced_url', displayName: 'Advanced URL', advanced: true },
  ],
};

const llmManifest: ComponentManifestDTO = {
  componentId: 'kineticflux.llm', vendor: 'kineticflux', name: 'llm',
  displayName: 'Language Model', description: 'LLM node', icon: 'cpu',
  category: ComponentCategoryENUM.LLM, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [],
  outputs: [{ type: 'HANDLE', name: 'llm', displayName: 'LLM', handleType: 'LLM' }],
};

const agentManifest: ComponentManifestDTO = {
  componentId: 'kineticflux.agent', vendor: 'kineticflux', name: 'agent',
  displayName: 'Agent', description: 'Agent node', icon: 'bot',
  category: ComponentCategoryENUM.LLM, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.HANDLE, name: 'llm', displayName: 'Language Model', accepts: 'LLM' },
    { type: InputTypeENUM.STRING, name: 'system_prompt', displayName: 'System Prompt' },
  ],
  outputs: [{ type: 'HANDLE', name: 'agent', displayName: 'Agent', handleType: 'Agent' }],
};

const oneRequiredManifest: ComponentManifestDTO = {
  componentId: 'test.one_required', vendor: 'test', name: 'one_required',
  displayName: 'One Required', description: '', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [{ type: InputTypeENUM.STRING, name: 'token_url', displayName: 'Token URL', required: true }],
  outputs: [],
};

const sevenRequiredManifest: ComponentManifestDTO = {
  componentId: 'test.seven_required', vendor: 'test', name: 'seven_required',
  displayName: 'Seven Required', description: '', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: Array.from({ length: 7 }, (_, i) => ({
    type: InputTypeENUM.STRING, name: `f${i}`, displayName: `Field ${i}`, required: true,
  })),
  outputs: [],
};

// W3 fixture — a typical connector component: a CONNECTOR_INSTANCE picker and
// a JSON_SCHEMA config (both never wirable) alongside one wirable STRING input.
const connectorInstanceManifest: ComponentManifestDTO = {
  componentId: 'slack.slack_post', vendor: 'slack', name: 'slack_post',
  displayName: 'Slack Post', description: '', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'connection', displayName: 'Connection', vendor: 'slack' },
    { type: InputTypeENUM.JSON_SCHEMA, name: 'schema', displayName: 'Schema' },
    { type: InputTypeENUM.STRING, name: 'text', displayName: 'Text' },
  ],
  outputs: [],
};

// Roulette F1 — a component with a non-advanced, activeWhen-gated STRING input.
// `gated` is active only when data.mode === 'ADVANCED'; under the default
// (mode unset) it is inactive → NodeInputForm renders no row and ComponentNode
// must render NO target handle for it (no floating header-fallback dot).
const gatedInputManifest: ComponentManifestDTO = {
  componentId: 'test.gated_input', vendor: 'test', name: 'gated_input',
  displayName: 'Gated Input', description: '', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'always', displayName: 'Always' },
    { type: InputTypeENUM.STRING, name: 'gated', displayName: 'Gated', activeWhen: { mode: 'ADVANCED' } },
  ],
  outputs: [],
};

const llmWithSourceManifest: ComponentManifestDTO = {
  ...llmManifest, componentId: 'test.llm-with-source',
  inputs: [
    { type: InputTypeENUM.TAB, name: 'modelSource', displayName: 'Model source', options: ['BYO', 'KF_TIER'], value: 'BYO' },
    { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'anthropicCredential', displayName: 'Anthropic connection', required: true, vendor: 'anthropic', activeWhen: { modelSource: 'BYO' } },
  ],
} as ComponentManifestDTO;
const allManifests = [fakeManifest, fakeManifestWithAdvanced, llmManifest, llmWithSourceManifest, agentManifest, oneRequiredManifest, sevenRequiredManifest, connectorInstanceManifest, gatedInputManifest];
const manifestMap = new Map(allManifests.map((m) => [m.componentId, m]));

vi.mock('./TranslatedManifestsContext', () => ({
  useInUserLanguage: (manifests: unknown) => manifests,
  useTranslatedManifestCtx: (id: string) => allManifests.find((m) => m.componentId === id),
  useTranslatedManifestsCtx: () => manifestMap,
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: {
    userPermissions: { organizationId: string | null }[];
    hasPermission: (orgId: string | null, perm: string) => boolean;
  }) => unknown) =>
    sel({
      userPermissions: [{ organizationId: 'org-1' }],
      hasPermission: () => true,
    }),
}));

// useFlowComponentDrift is called by useIsOutdated inside ComponentNode.
// vi.hoisted ensures the fn reference is available when vi.mock factory runs.
const { mockUseFlowComponentDrift } = vi.hoisted(() => ({
  mockUseFlowComponentDrift: vi.fn(() => ({
    data: {
      draft: { flowVersionId: 'fv', computedAt: 'now', drift: [] as unknown[] },
      published: { flowVersionId: null, computedAt: 'now', drift: [] as unknown[] },
    },
    isSuccess: true,
  })),
}));
vi.mock('@/api/flows/useFlowComponentDrift', () => ({
  useFlowComponentDrift: mockUseFlowComponentDrift,
}));

// AssistVertexButton hides itself when Assist is unavailable. Default to
// unavailable — this replicates the prior in-test behavior (no assist config
// query data) so existing tab-order-sensitive tests are unaffected. The F2
// suite flips it to available so read-only gating is the ONLY thing hiding it.
const { mockUseAssistAvailability } = vi.hoisted(() => ({
  mockUseAssistAvailability: vi.fn<() => { available: boolean; reason: string | null }>(() => ({
    available: false,
    reason: null,
  })),
}));
vi.mock('@/hooks/useAssistAvailability', () => ({
  useAssistAvailability: mockUseAssistAvailability,
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient();
  return (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <TooltipProvider delayDuration={0}>
          <ReactFlowProvider>{children}</ReactFlowProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

const baseProps = {
  id: 'n1', selected: false, dragging: false, isConnectable: true, zIndex: 0,
  type: 'component', positionAbsoluteX: 0, positionAbsoluteY: 0,
  width: undefined, height: undefined, draggable: true, deletable: true, selectable: true,
} as const;

describe('ComponentNode', () => {
  it('renders header and summary', () => {
    const { container } = render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />, { wrapper });
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
    expect(screen.getByText(/connector · v1/)).toBeInTheDocument();
    // Input count rendered as a number in the footer icon bar
    expect(container.querySelector('footer span')).toHaveTextContent('2');
  });

  it('renders target handles for wirable inputs and one output handle', () => {
    const { container } = render(
      <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />, { wrapper },
    );
    const handles = container.querySelectorAll('.react-flow__handle');
    // 2 target handles (tools: HANDLE, token_url: STRING — both wirable)
    // + 1 source handle (output "connection")
    expect(handles).toHaveLength(3);
  });

  it('renders NO handle dot for never-wirable inputs (CONNECTOR_INSTANCE, JSON_SCHEMA) — W3', () => {
    const { container } = render(
      <ComponentNode {...baseProps} data={{ componentId: 'slack.slack_post' }} />, { wrapper },
    );
    const handles = [...container.querySelectorAll('.react-flow__handle')];
    // Only the wirable STRING input gets a target dot; the connectorInstance
    // picker and JSON_SCHEMA config must not render dead dots.
    expect(handles.map((h) => h.getAttribute('data-handleid'))).toEqual(['text']);
  });

  it('renders fallback for unknown componentId', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'nope.gone' }} />, { wrapper });
    expect(screen.getByText(/unknown component/i)).toBeInTheDocument();
    expect(screen.getByText('nope.gone')).toBeInTheDocument();
  });

  it('renders inline form rows for non-advanced inputs including HANDLE inputs', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />, { wrapper });
    // Token URL is a non-advanced STRING input — should appear as a label in NodeInputForm
    expect(screen.getByText('Token URL')).toBeInTheDocument();
    // Tools is a non-advanced HANDLE input — should also appear as a label now
    expect(screen.getByText('Tools')).toBeInTheDocument();
  });

  it('does not render an Advanced button (panel auto-opens on selection)', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request_adv' }} />, { wrapper });
    expect(screen.queryByRole('button', { name: /open advanced panel/i })).toBeNull();
  });

  it('reflects vertex status from RunNodeStatusContext via data-status', () => {
    const state: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['n1', 'building']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [],
      loopProgress: new Map(),
      logs: [],
      connectionStatus: 'connected',
    };
    const { container } = render(
      <RunNodeStatusContext.Provider value={state}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunNodeStatusContext.Provider>,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.getAttribute('data-status')).toBe('building');
  });

  it('uses border-yellow-500 class when building', () => {
    const state: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['n1', 'building']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [],
      loopProgress: new Map(),
      logs: [],
      connectionStatus: 'connected',
    };
    const { container } = render(
      <RunNodeStatusContext.Provider value={state}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunNodeStatusContext.Provider>,
      { wrapper },
    );
    const card = container.querySelector('[data-status="building"]');
    expect(card?.className).toContain('border-yellow-500');
  });

  it('defaults to pending status when vertex not in context map', () => {
    const state: RunEventsState = {
      runStatus: 'idle',
      vertexStatus: new Map(),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
      contentBlocks: [],
      loopProgress: new Map(),
      logs: [],
      connectionStatus: 'connected',
    };
    const { container } = render(
      <RunNodeStatusContext.Provider value={state}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunNodeStatusContext.Provider>,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.getAttribute('data-status')).toBe('pending');
  });

  it('uses ring-2 ring-indigo-200 for selection, not border-indigo-500', () => {
    const { container } = render(
      <ComponentNode {...baseProps} selected={true} data={{ componentId: 'adp.adp_api_request' }} />,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.className).toContain('ring-2');
    expect(card?.className).toContain('ring-indigo-200');
    expect(card?.className).not.toContain('border-indigo-500');
  });

  it('renders an amber !N badge in the header when required inputs are unfilled', () => {
    render(
      <ComponentNode {...baseProps} data={{ componentId: 'test.one_required' }} />,
      { wrapper },
    );
    const badge = screen.getByTestId('node-incompleteness-badge');
    expect(badge).toBeInTheDocument();
    expect(badge.textContent).toBe('!1');
    expect(badge).toHaveAttribute('aria-label', expect.stringContaining('1'));
  });

  it('nor when an edge supplies the input (svc-059-02, web-907-05)', () => {
    const edges = [{ id: 'e1', source: 'llm-1', target: 'one', sourceHandle: 'llm', targetHandle: 'token_url' } as Edge];
    const nodes = [{ id: 'llm-1', position: { x: 0, y: 0 }, data: { componentId: 'kineticflux.llm' } } as Node];
    render(
      <IncomingByInputProvider nodes={nodes} edges={edges} manifests={manifestMap}>
        <ComponentNode {...baseProps} id="one" data={{ componentId: 'test.one_required' }} />
      </IncomingByInputProvider>,
      { wrapper },
    );
    expect(screen.queryByTestId('node-incompleteness-badge')).not.toBeInTheDocument();
  });

  it('does not render the badge when all required inputs are filled', () => {
    render(
      <ComponentNode {...baseProps} data={{ componentId: 'test.one_required', token_url: 'https://x' }} />,
      { wrapper },
    );
    expect(screen.queryByTestId('node-incompleteness-badge')).not.toBeInTheDocument();
  });

  it('badge tooltip lists missing displayNames capped at 5 with +N more', async () => {
    const user = userEvent.setup();
    render(
      <ComponentNode {...baseProps} data={{ componentId: 'test.seven_required' }} />,
      { wrapper },
    );
    const badge = screen.getByTestId('node-incompleteness-badge');
    expect(badge.textContent).toBe('!7');

    // Open the tooltip by focusing the badge — Radix shows on focus too.
    await user.tab();
    const tip = await screen.findByTestId('node-incompleteness-tooltip');
    expect(tip).toHaveTextContent('Missing required inputs:');
    expect(tip).toHaveTextContent('Field 0');
    expect(tip).toHaveTextContent('Field 4');
    expect(tip).toHaveTextContent('+2 more');
    expect(tip).not.toHaveTextContent('Field 5');
  });
});

describe('ComponentNode — connected badge via incomingByInput', () => {
  it('renders editor (not badge) for unwired inputs when no edges are present', () => {
    render(
      <ComponentNode
        {...baseProps}
        id="agent-1"
        data={{ componentId: 'kineticflux.agent' }}
      />,
      { wrapper },
    );
    // Both inputs should be visible in the form
    expect(screen.getByText('Language Model')).toBeInTheDocument();
    expect(screen.getByText('System Prompt')).toBeInTheDocument();
    // With no incoming edges, no badge should appear
    expect(screen.queryByText(/^from /)).toBeNull();
  });

  it('renders the connected badge when an edge targets the llm input', () => {
    // IncomingByInputProvider now computes the incomingByInput map; pass the
    // graph directly rather than via useEdges/useNodes mocks.
    const testNodes: Node[] = [
      {
        id: 'llm-1',
        type: 'component',
        position: { x: 0, y: 0 },
        data: { componentId: 'kineticflux.llm' },
      } as Node,
    ];
    const testEdges: Edge[] = [
      {
        id: 'e1',
        source: 'llm-1',
        target: 'agent-1',
        sourceHandle: 'llm',
        targetHandle: 'llm',
      } as Edge,
    ];

    render(
      <IncomingByInputProvider nodes={testNodes} edges={testEdges} manifests={manifestMap}>
        <ComponentNode
          {...baseProps}
          id="agent-1"
          data={{ componentId: 'kineticflux.agent' }}
        />
      </IncomingByInputProvider>,
      { wrapper },
    );

    // ConnectedInputBadge renders "from <UpstreamDisplayName>.<sourceHandle>"
    // (the ↳ arrow is aria-hidden and not in the accessible text)
    expect(screen.getByText('from Language Model.llm')).toBeInTheDocument();
  });
});

describe('ComponentNode — outdated badge', () => {
  it('shows the outdated badge when drift hook reports this vertex', () => {
    mockUseFlowComponentDrift.mockReturnValue({
      data: {
        draft: {
          flowVersionId: 'fv',
          computedAt: 'now',
          drift: [
            {
              vertexId: 'n1',
              componentId: 'adp.adp_api_request',
              stampedVersion: 1,
              liveVersion: 2,
              hasBreaking: false,
              entries: [],
            },
          ],
        },
        published: { flowVersionId: null, computedAt: 'now', drift: [] },
      },
      isSuccess: true,
    });
    render(
      <ComponentNode {...baseProps} id="n1" data={{ componentId: 'adp.adp_api_request', componentVersion: 1 }} />,
      { wrapper },
    );
    expect(screen.getByRole('img', { name: /component update available/i })).toBeInTheDocument();
    // Reset for subsequent tests
    mockUseFlowComponentDrift.mockReturnValue({
      data: {
        draft: { flowVersionId: 'fv', computedAt: 'now', drift: [] as unknown[] },
        published: { flowVersionId: null, computedAt: 'now', drift: [] as unknown[] },
      },
      isSuccess: true,
    });
  });

  it('does not show the outdated badge when this vertex is not in drift', () => {
    mockUseFlowComponentDrift.mockReturnValue({
      data: {
        draft: { flowVersionId: 'fv', computedAt: 'now', drift: [] },
        published: { flowVersionId: null, computedAt: 'now', drift: [] },
      },
      isSuccess: true,
    });
    render(
      <ComponentNode {...baseProps} id="n1" data={{ componentId: 'adp.adp_api_request', componentVersion: 1 }} />,
      { wrapper },
    );
    expect(screen.queryByRole('img', { name: /component update available/i })).not.toBeInTheDocument();
  });
});

// ── Finding #1: inline edits route through onNodeInputChange (dirty-tracking) ─
// Verifies that typing in a STRING input inside the in-canvas form calls
// onNodeInputChange from CanvasRunControlsContext rather than calling
// setNodes directly — so the parent FlowsCanvasInner can both update the node
// data AND call setDirty(true).
describe('ComponentNode — inline edit dirty-tracking (finding #1)', () => {
  const idleRunEvents: RunEventsState = {
    runStatus: 'idle',
    vertexStatus: new Map(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    lastEventId: null,
    contentBlocks: [],
    loopProgress: new Map(),
    logs: [],
    connectionStatus: 'connected',
  };

  it('calls onNodeInputChange when a string input value changes', async () => {
    const onNodeInputChange = vi.fn();
    const controls: CanvasRunControls = {
      flowId: 'f1',
      activeFlowRunId: null,
      canExecute: true,
      dirty: false,
      ensureSaved: vi.fn(async () => true),
      onRunStarted: vi.fn(),
      onNodeInputChange,
      onNodeInputNormalize: vi.fn(),
    };

    const qc = new QueryClient();
    // agentManifest has a STRING input 'system_prompt' — suitable for a real
    // text-change interaction.
    const { container } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <TooltipProvider delayDuration={0}>
            <ReactFlowProvider>
              <RunNodeStatusContext.Provider value={idleRunEvents}>
                <CanvasRunControlsContext.Provider value={controls}>
                  <ComponentNode
                    {...baseProps}
                    id="agent-1"
                    data={{ componentId: 'kineticflux.agent' }}
                  />
                </CanvasRunControlsContext.Provider>
              </RunNodeStatusContext.Provider>
            </ReactFlowProvider>
          </TooltipProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    // The system_prompt STRING input renders as a textarea or input.
    // xyflow sets pointer-events:none on non-selectable nodes, but our
    // interactive children carry pointer-events-auto — check the container
    // still contains the input before interacting.
    // web-23-F4: assert the input IS rendered so the meaningful callback
    // assertion always executes (a missing input means the form broke).
    const input = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      '[data-input-row][data-input-name="system_prompt"] input, [data-input-row][data-input-name="system_prompt"] textarea',
    );
    expect(input, 'system_prompt input should be rendered by ComponentNode').not.toBeNull();
    const user = userEvent.setup();
    await user.clear(input!);
    await user.type(input!, 'hello');
    expect(onNodeInputChange).toHaveBeenCalledWith('agent-1', 'system_prompt', expect.any(String));
  });
});

describe('ComponentNode — opaque tier badge', () => {
  it('shows the tier badge (no version) for an unconfigured KF-tier llm vertex', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'kineticflux.llm' }} />, { wrapper });
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Focus');
  });

  it('shows the pinned version when versionPin is set', () => {
    render(
      <ComponentNode
        {...baseProps}
        data={{ componentId: 'kineticflux.llm', modelSource: 'KF_TIER', tier: 'DEEP', versionPin: '2' }}
      />,
      { wrapper },
    );
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Deep 2');
  });

  it('hides the tier badge for a BYO llm vertex', () => {
    render(
      <ComponentNode {...baseProps} data={{ componentId: 'kineticflux.llm', modelSource: 'BYO' }} />,
      { wrapper },
    );
    expect(screen.queryByTestId('tier-badge')).toBeNull();
  });

  it('asks an older step on a tier for no connection, though a new one would need it', () => {
    const { unmount } = render(<ComponentNode {...baseProps} data={{ componentId: 'test.llm-with-source', componentVersion: 8 }} />, { wrapper });
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Focus');
    expect(screen.queryByTestId('node-incompleteness-badge')).toBeNull();
    unmount();
    render(<ComponentNode {...baseProps} data={{ componentId: 'test.llm-with-source', componentVersion: 9 }} />, { wrapper });
    expect(screen.queryByTestId('tier-badge')).toBeNull();
    expect(screen.getByTestId('node-incompleteness-badge')).toBeInTheDocument();
  });

  it('hides the tier badge for non-llm components', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />, { wrapper });
    expect(screen.queryByTestId('tier-badge')).toBeNull();
  });
});

// QA finding #10: the publish-error red ring (`publishFailedNodes` in
// FlowsCanvasPage, surfaced here via PublishFailedContext) used to self-clear
// the instant the user selected the node to investigate it — before they had
// changed anything — leaving no visual trace that the error was still live.
// This harness mimics FlowsCanvasPage's real Set<nodeId> state (a plain
// static mock couldn't prove `clear` actually removes the node) so these
// tests exercise the real persist/clear lifecycle, not just prop plumbing.
function PublishFailedHarness({
  initiallyFailed,
  neverRuns = [],
  children,
}: {
  initiallyFailed: string[];
  neverRuns?: string[];
  children: ReactNode;
}) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set(initiallyFailed));
  const value: PublishFailedCtxValue = {
    isFailed: (nodeId) => failed.has(nodeId),
    neverRuns: (nodeId) => neverRuns.includes(nodeId),
    clear: (nodeId) =>
      setFailed((prev) => {
        if (!prev.has(nodeId)) return prev;
        const next = new Set(prev);
        next.delete(nodeId);
        return next;
      }),
  };
  return <PublishFailedContext.Provider value={value}>{children}</PublishFailedContext.Provider>;
}

describe('ComponentNode — publish-failed red ring persistence (QA finding #10)', () => {
  it('renders the red ring when the node is flagged as publish-failed', () => {
    const { container } = render(
      <PublishFailedHarness initiallyFailed={['n1']}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </PublishFailedHarness>,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.className).toContain('ring-red-500');
    // `animate-pulse` fades what it is on to half: only the frame, never the texts in it (web-910-08).
    expect(card?.className).not.toContain('animate-pulse');
    expect(screen.getByTestId('node-publish-failed-pulse')).toBeEmptyDOMElement();
    expect(screen.getByTestId('node-publish-failed-badge')).toBeInTheDocument();
  });

  it('does NOT clear the red ring on mere selection — it must survive the user clicking the node to investigate it', () => {
    const { container } = render(
      <PublishFailedHarness initiallyFailed={['n1']}>
        <ComponentNode {...baseProps} selected={true} data={{ componentId: 'adp.adp_api_request' }} />
      </PublishFailedHarness>,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.className).toContain('ring-red-500');
    expect(screen.getByTestId('node-publish-failed-badge')).toBeInTheDocument();
  });

  // That an edit clears it too is up to the page: ../__tests__/editing.test.tsx.

  it('clears the red ring when the dismiss badge is explicitly clicked', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PublishFailedHarness initiallyFailed={['n1']}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </PublishFailedHarness>,
      { wrapper },
    );

    expect(container.querySelector('[data-status]')?.className).toContain('ring-red-500');

    await user.click(screen.getByTestId('node-publish-failed-badge'));

    expect(container.querySelector('[data-status]')?.className).not.toContain('ring-red-500');
    expect(screen.queryByTestId('node-publish-failed-badge')).not.toBeInTheDocument();
  });

  it('marks a step that can never run, without the red ring of a failed publish', () => {
    const { container } = render(
      <PublishFailedHarness initiallyFailed={[]} neverRuns={['n1']}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </PublishFailedHarness>,
      { wrapper },
    );
    expect(screen.getByRole('button', { name: 'This step can never run' })).toBeInTheDocument();
    expect(container.querySelector('[data-status]')?.className).not.toContain('ring-red-500');
  });

  it('renders no red ring or badge when the node is not publish-failed', () => {
    const { container } = render(
      <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />,
      { wrapper },
    );
    expect(container.querySelector('[data-status]')?.className).not.toContain('ring-red-500');
    expect(screen.queryByTestId('node-publish-failed-badge')).not.toBeInTheDocument();
  });
});

// ── Shared run-status/run-controls harness for the preview-eye + loop-pill
//    coverage (F5/F6) ─────────────────────────────────────────────────────────
function runState(overrides: Partial<RunEventsState>): RunEventsState {
  return {
    runStatus: 'idle',
    vertexStatus: new Map(),
    vertexErrors: new Map(),
    vertexOutputSummaries: new Map(),
    lastEventId: null,
    contentBlocks: [],
    loopProgress: new Map(),
    logs: [],
    connectionStatus: 'connected',
    ...overrides,
  };
}

function RunContextHarness({
  activeFlowRunId,
  status,
  children,
}: {
  activeFlowRunId: string | null;
  status: VertexStatus;
  children: ReactNode;
}) {
  const controls: CanvasRunControls = {
    flowId: 'f1',
    activeFlowRunId,
    canExecute: true,
    dirty: false,
    ensureSaved: vi.fn(async () => true),
    onRunStarted: vi.fn(),
    onNodeInputChange: vi.fn(),
    onNodeInputNormalize: vi.fn(),
  };
  return (
    <RunNodeStatusContext.Provider value={runState({ vertexStatus: new Map([['n1', status]]) })}>
      <CanvasRunControlsContext.Provider value={controls}>{children}</CanvasRunControlsContext.Provider>
    </RunNodeStatusContext.Provider>
  );
}

// ── Finding F1 (2026-08-07-componentnod-1-1) — activeWhen-gated input handles ──
describe('ComponentNode — activeWhen-gated input handles (roulette F1)', () => {
  it('renders NO target handle for an input hidden by an unmet activeWhen', () => {
    const { container } = render(
      <ComponentNode {...baseProps} data={{ componentId: 'test.gated_input' }} />,
      { wrapper },
    );
    const ids = [...container.querySelectorAll('.react-flow__handle')].map((h) =>
      h.getAttribute('data-handleid'),
    );
    // `gated` is inactive (data.mode !== 'ADVANCED') → no floating header-fallback
    // dot; only the always-active input renders a handle.
    expect(ids).toContain('always');
    expect(ids).not.toContain('gated');
  });

  it('renders the target handle once the activeWhen gate is satisfied (reactivation)', () => {
    const { container } = render(
      <ComponentNode {...baseProps} data={{ componentId: 'test.gated_input', mode: 'ADVANCED' }} />,
      { wrapper },
    );
    const ids = [...container.querySelectorAll('.react-flow__handle')].map((h) =>
      h.getAttribute('data-handleid'),
    );
    expect(ids).toContain('always');
    expect(ids).toContain('gated');
  });
});

// ── Finding F2 (2026-08-07-componentnod-1-2) — Assist button read-only gating ──
describe('ComponentNode — Assist button read-only gating (roulette F2)', () => {
  beforeEach(() => {
    // Assist must be AVAILABLE so the only thing that can hide the button is
    // the read-only gate under test (otherwise the read-only assertion passes
    // vacuously). Reset in afterEach so later suites keep the file default.
    mockUseAssistAvailability.mockReturnValue({ available: true, reason: null });
  });
  afterEach(() => {
    mockUseAssistAvailability.mockReturnValue({ available: false, reason: null });
  });

  it('renders the Assist button in edit mode', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />, { wrapper });
    expect(screen.getByTestId('assist-vertex-button')).toBeInTheDocument();
  });

  it('does NOT render the Assist button when the canvas is read-only', () => {
    render(
      <CanvasModeProvider value="readOnly">
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </CanvasModeProvider>,
      { wrapper },
    );
    expect(screen.queryByTestId('assist-vertex-button')).not.toBeInTheDocument();
  });
});

// ── Finding 1-1 (2026-08-15-componentnod-1-1) — Run button read-only gating ──────
// The Run button (VertexRunButton) triggers a partial run (useRunPartial →
// creates FlowRun rows + consumes org budget). It must respect the same
// read-only contract that hides the adjacent AssistVertexButton, so a
// FLOW_EXECUTE holder cannot fire a run on a canvas presented as read-only
// (platform-admin support-viewing OR a flow locked by another user). The
// existing canExecute (FLOW_EXECUTE) permission gate still applies in edit mode.
describe('ComponentNode — Run button read-only gating (roulette 1-1)', () => {
  it('renders the Run button in edit mode when the user canExecute', () => {
    // RunContextHarness supplies canExecute: true + flowId, so the button's
    // internal permission gate is satisfied — the only variable is read-only.
    render(
      <RunContextHarness activeFlowRunId={null} status="pending">
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunContextHarness>,
      { wrapper },
    );
    expect(screen.getByTestId('vertex-run-button')).toBeInTheDocument();
  });

  it('does NOT render the Run button when the canvas is read-only', () => {
    render(
      <CanvasModeProvider value="readOnly">
        <RunContextHarness activeFlowRunId={null} status="pending">
          <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
        </RunContextHarness>
      </CanvasModeProvider>,
      { wrapper },
    );
    expect(screen.queryByTestId('vertex-run-button')).not.toBeInTheDocument();
  });
});

// ── Finding F5 (2026-08-07-componentnod-1-5) — preview modal must not auto-reopen ─
// ── + F6 (2026-08-07-componentnod-1-6) — preview-eye + loop-pill coverage ────────
describe('ComponentNode — output preview eye + auto-reopen guard (roulette F5/F6)', () => {
  it('the preview eye opens the OutputPreviewModal when built with an active run (F6)', async () => {
    const user = userEvent.setup();
    render(
      <RunContextHarness activeFlowRunId="run-1" status="built">
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunContextHarness>,
      { wrapper },
    );
    // Closed until the user clicks.
    expect(screen.queryByTestId('output-preview-modal')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Preview output' }));
    expect(screen.getByTestId('output-preview-modal')).toBeInTheDocument();
  });

  it('does NOT auto-reopen the preview for a new run (F5)', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <RunContextHarness activeFlowRunId="run-1" status="built">
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunContextHarness>,
      { wrapper },
    );

    // User opens the preview during the run.
    await user.click(screen.getByRole('button', { name: 'Preview output' }));
    expect(screen.getByTestId('output-preview-modal')).toBeInTheDocument();

    // A NEW run takes the place of the finished one while the vertex is still 'built'. The
    // modal MUST stay closed — reopening requires an explicit eye click.
    rerender(
      <RunContextHarness activeFlowRunId="run-2" status="built">
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunContextHarness>,
    );
    expect(screen.queryByTestId('output-preview-modal')).not.toBeInTheDocument();
  });

  it('renders the loop iteration pill for a non-empty loopProgress entry (F6)', () => {
    render(
      <RunNodeStatusContext.Provider
        value={runState({ loopProgress: new Map([['n1', { current: 2, total: 5, finished: false }]]) })}
      >
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />
      </RunNodeStatusContext.Provider>,
      { wrapper },
    );
    expect(screen.getByText('iter 2/5')).toBeInTheDocument();
  });
});

describe('ComponentNode — output handles follow their rows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('moves an output handle when the form above it gets higher', () => {
    const observers: { callback: () => void; targets: Element[] }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      private readonly entry: { callback: () => void; targets: Element[] };
      constructor(callback: () => void) {
        this.entry = { callback, targets: [] };
        observers.push(this.entry);
      }
      observe(target: Element) { this.entry.targets.push(target); }
      unobserve() {}
      disconnect() { this.entry.targets = []; }
    });
    let formHeight = 100;
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-output-row') ? 40 + formHeight : 0;
    });

    const { container } = render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_api_request' }} />, { wrapper });
    const handle = () => container.querySelector<HTMLElement>('[data-handleid="connection"]')!;
    expect(handle().style.top).toBe('140px');

    // Only the form changes its size: the row of the output keeps its own and just moves.
    formHeight = 160;
    const form = container.querySelector('header')!.nextElementSibling!;
    const rafCallbacks: FrameRequestCallback[] = [];
    const origRaf = globalThis.requestAnimationFrame;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    try {
      act(() => observers.filter((o) => o.targets.includes(form)).forEach((o) => o.callback()));
      act(() => {
        while (rafCallbacks.length > 0) rafCallbacks.shift()!(performance.now());
      });
    } finally {
      vi.stubGlobal('requestAnimationFrame', origRaf);
    }
    expect(handle().style.top).toBe('200px');
  });
});
