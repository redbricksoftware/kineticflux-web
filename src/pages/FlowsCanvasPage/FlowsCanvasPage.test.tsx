import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, cleanup, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { forget, keepForCanvas, waitingFor } from '@/canvas/triggerSecretHandover';
import { useWebhookSecretCache } from '@/canvas/WebhookSecretCacheContext';
import { FlowsCanvasPage } from './FlowsCanvasPage';
import { assistStreamKey, setTurnBeingSaved } from '@/modals/AssistantPanel/hooks/assistStreamRegistry';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAlertStore } from '@/stores/alertStore';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import type * as CanvasHelpers from './canvasHelpers';
import { makeAxiosError } from '@/test/makeAxiosError';
import { newQueryCache } from '@/api/queryClient';
import { RefusedBanner } from '@/components/ui/unsaved-work';
import { markReseedIntent, resetReseedIntents } from '@/lib/canvasReseedIntent';

// ------------------------------------------------------------------
// Mock @xyflow/react — it requires browser APIs (ResizeObserver, etc.)
// not available in jsdom.
// ------------------------------------------------------------------
let lastReactFlowProps: Record<string, unknown> = {};
vi.mock('@xyflow/react', async () => {
  const { usePublishFailedContext } = await import('./publishFailedContext');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  const MockReactFlow = (props: {
    children?: React.ReactNode;
    nodes?: { id: string }[];
    onNodeClick?: (e: React.MouseEvent, node: { id: string }) => void;
    onInit?: (instance: {
      toObject: () => unknown;
      setViewport: () => void;
      fitView: () => void;
      getViewport: () => { x: number; y: number; zoom: number };
      screenToFlowPosition: (p: { x: number; y: number }) => { x: number; y: number };
      getNodes: () => { id: string }[];
    }) => void;
    [key: string]: unknown;
  }) => {
    lastReactFlowProps = props;
    const { children, nodes, onNodeClick, onInit } = props;
    const { neverRuns } = usePublishFailedContext();
    React.useEffect(() => {
        onInit?.({
          toObject: () => ({ nodes: nodes ?? [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }),
          setViewport: () => {},
          fitView: () => {},
          getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
          screenToFlowPosition: (p: { x: number; y: number }) => p,
          getNodes: () => nodes ?? [],
        });
    }, [nodes, onInit]);
    return React.createElement(
      'div',
      { 'data-testid': 'react-flow' },
      ...(nodes ?? []).map((n) =>
        React.createElement(
          'button',
          {
            key: n.id,
            type: 'button',
            'data-testid': `mock-node-${n.id}`,
            'data-never-runs': neverRuns(n.id), // what ComponentNode turns into its badge
            onClick: (e: React.MouseEvent) => onNodeClick?.(e, n),
          },
          n.id,
        ),
      ),
      children,
    );
  };
  return {
    ReactFlow: MockReactFlow,
    ReactFlowProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    Background: () => null,
    Controls: () => null,
    MiniMap: () => null,
    addEdge: vi.fn((params: unknown, eds: unknown[]) => [...eds, params]),
    useNodesState: (init: unknown[]) => {
      const [nodes, setNodes] = React.useState(init);
      return [nodes, setNodes, vi.fn()];
    },
    useEdgesState: (init: unknown[]) => {
      const [edges, setEdges] = React.useState(init);
      return [edges, setEdges, vi.fn()];
    },
    useReactFlow: () => ({
      setNodes: vi.fn(),
      toObject: vi.fn(() => ({ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } })),
      flowToScreenPosition: (pos: { x: number; y: number }) => pos,
    }),
    useNodes: () => [],
    useEdges: () => [],
    // Used by ComponentAssistPopover's useVertexAnchorPosition (indirectly
    // rendered as part of the real FlowsCanvasPage tree here). No mocked node
    // lookup exists in this fully-replaced mock, so useInternalNode returns
    // undefined — the popover falls back to its static position, which these
    // tests don't assert on.
    useViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    useInternalNode: () => undefined,
    ConnectionLineType: { Bezier: 'default', SimpleBezier: 'simplebezier', Step: 'step', SmoothStep: 'smoothstep', Straight: 'straight' },
  };
});

// ------------------------------------------------------------------
// Mock @/api/flows — bypass axios entirely
// ------------------------------------------------------------------
vi.mock('@/api/flows', () => ({
  getFlow: vi.fn(),
}));
import { getFlow } from '@/api/flows';

// ------------------------------------------------------------------
// Mock @/api/runs — cancelRun
// ------------------------------------------------------------------
vi.mock('@/api/runs', () => ({
  cancelRun: vi.fn().mockResolvedValue(undefined),
}));
import { cancelRun } from '@/api/runs';

// ------------------------------------------------------------------
// Mock ./runs/RunEventsContext — control runStatus for StopButton tests
// ------------------------------------------------------------------
let mockRunStatus: string = 'idle';
vi.mock('./runs/RunEventsContext', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    RunEventsProvider: ({ children }: { children: unknown }) => children,
    useRunNodeStatusContext: () => ({
      runStatus: mockRunStatus,
      vertexStatus: new Map(),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      loopProgress: new Map(),
    }),
    useRunLogsContext: () => ({ logs: [] }),
    RunNodeStatusContext: {
      Provider: ({ children }: { children: unknown }) =>
        React.createElement(React.Fragment, null, children),
    },
    RunLogsContext: {
      Provider: ({ children }: { children: unknown }) =>
        React.createElement(React.Fragment, null, children),
    },
  };
});

// ------------------------------------------------------------------
// Mock Palette to avoid nested API calls; capture props for assertions
// ------------------------------------------------------------------
let lastPaletteProps: { selectedNodes?: ReadonlyArray<{ id: string }>; manifestsById?: ReadonlyMap<string, unknown>; onAddComponent?: (id: string) => void } | null = null;
let paletteSecrets: ReturnType<typeof useWebhookSecretCache>['get'];
vi.mock('./Palette/Palette', () => ({
  Palette: (props: { selectedNodes?: ReadonlyArray<{ id: string }>; manifestsById?: ReadonlyMap<string, unknown>; onAddComponent?: (id: string) => void }) => {
    lastPaletteProps = props;
    paletteSecrets = useWebhookSecretCache().get;
    return null;
  },
}));

// ------------------------------------------------------------------
// Mock SaveAsTemplateModal; capture the `flow` prop it is handed. The real
// modal renders nothing while closed, so a null-rendering recorder is
// behavior-neutral for every other test in this file.
// ------------------------------------------------------------------
interface TemplateFlow { flowId?: string; description?: string | null; organizationId?: string; data?: { nodes?: unknown[] }; hasUnpublishedChanges?: boolean }
let lastSaveAsTemplateFlow: TemplateFlow | null = null;
vi.mock('@/modals/SaveAsTemplateModal', () => ({
  SaveAsTemplateModal: (props: { flow: TemplateFlow }) => {
    lastSaveAsTemplateFlow = props.flow;
    return null;
  },
}));

// ------------------------------------------------------------------
// Mock useComponentManifests for manifest lookup
// ------------------------------------------------------------------
const advManifest = {
  componentId: 'test.comp',
  vendor: 'test', name: 'comp', displayName: 'Test Comp', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [
    { type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' },
    { type: InputTypeENUM.DATA, name: 'payload', displayName: 'Payload' },
    { type: InputTypeENUM.STRING, name: 'adv_url', displayName: 'Adv URL', advanced: true },
    { type: InputTypeENUM.STRING, name: 'object_key', displayName: 'Object key', advanced: true },
    { type: InputTypeENUM.SECRET, name: 'signing', displayName: 'Signing', advanced: true },
    { type: InputTypeENUM.SECRET_FILE, name: 'certificate', displayName: 'Certificate', advanced: true },
  ],
  outputs: [],
};

const authManifest = {
  componentId: 'slack.post_message',
  vendor: 'slack',
  name: 'post_message',
  displayName: 'Slack Post Message',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  inputs: [
    {
      type: InputTypeENUM.SECRET,
      name: 'botToken',
      displayName: 'Authentication',
      required: true,
      auth: { scope: 'connector', fieldKey: 'botToken' },
    } as InputDefinitionDTO,
    { type: InputTypeENUM.STRING, name: 'channel', displayName: 'Channel' },
  ],
  outputs: [],
};

// A connector component whose action input is a CONNECTOR_INSTANCE bound to a
// vendor. Two nodes of this kind from the same vendor are what the auto-inherit
// consensus effect operates on.
const connectorInstanceManifest = {
  componentId: 'acme.do_thing',
  vendor: 'acme',
  name: 'do_thing',
  displayName: 'Acme Do Thing',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  inputs: [
    {
      type: InputTypeENUM.CONNECTOR_INSTANCE,
      name: 'connection',
      displayName: 'Connection',
      vendor: 'acme',
    },
  ],
  outputs: [],
};

// The same list on every render, as from the query cache.
const allManifests = [advManifest, authManifest, connectorInstanceManifest];
let manifestsQuery: object = { data: allManifests };
vi.mock('@/hooks/useComponentManifests', () => ({
  useComponentManifests: () => manifestsQuery,
  useManifest: (id: string) => id === 'test.comp' ? advManifest : undefined,
}));

const updateFlowMutateAsync = vi.fn().mockResolvedValue({});
// Stable object identity across renders, mirroring react-query's useMutation
// result (which is referentially stable while its internal state is unchanged).
// An unstable `patch` reference would make the Cmd+S keydown effect re-run on
// every render, masking the stale-closure regression the keyboard test guards.
const updateFlowResult = {
  mutateAsync: updateFlowMutateAsync,
  isPending: false,
};
vi.mock('@/api/flows/useUpdateFlow', () => ({
  useUpdateFlow: () => updateFlowResult,
}));

// ------------------------------------------------------------------
// Mock canvasHelpers
// ------------------------------------------------------------------
vi.mock('./canvasHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof CanvasHelpers>();
  return {
    ...actual,
    buildIsValidConnection: vi.fn(() => () => true),
    buildOnDrop: vi.fn(() => () => {}),
    onDragOver: vi.fn(),
  };
});
import { buildOnDrop } from './canvasHelpers';

// ------------------------------------------------------------------
// Mock useUnsavedChangesGuard — useBlocker needs a data router which
// MemoryRouter is not; the hook's behavior is tested separately.
// We do track addEventListener calls to verify the beforeunload guard.
// ------------------------------------------------------------------
const capturedActiveValues: boolean[] = [];
vi.mock('@/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: (active: boolean) => {
    capturedActiveValues.push(active);
    // Mirror the real implementation's beforeunload registration so the
    // third test can verify it is NOT registered when active=false.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const React = require('react');
    React.useEffect(() => {
      if (!active) return;
      const handler = (e: BeforeUnloadEvent) => {
        e.preventDefault();
        e.returnValue = '';
      };
      window.addEventListener('beforeunload', handler);
      return () => window.removeEventListener('beforeunload', handler);
    }, [active]);
  },
}));

// ------------------------------------------------------------------
// Mock @/auth/authStore — adapted for actual store shape:
//   userPermissions: { organizationId, permissions }[]
//   hasPermission(orgId, perm): boolean
// ------------------------------------------------------------------
type UserPermissionEntry = { organizationId: string | null; permissions: PermissionENUM[] };
const authState: {
  userPermissions: UserPermissionEntry[];
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [{ organizationId: 'o', permissions: [] }],
  hasPermission(orgId, perm) {
    return authState.userPermissions.some(
      (e) => (e.organizationId === null || e.organizationId === orgId) &&
        (e.permissions as string[]).includes(perm as string),
    );
  },
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: Object.assign(<T,>(sel: (s: typeof authState) => T) => sel(authState), { getState: () => ({ ...authState, accessToken: 'token' }) }),
  // `platformPerms` seeds a null-org entry — the only kind that satisfies a
  // hasPermission(null, …) gate. Org-scoped entries never match one.
  __setPermissions: (perms: string[], platformPerms: string[] = []) => {
    authState.userPermissions = [
      { organizationId: 'o', permissions: perms as PermissionENUM[] },
      ...(platformPerms.length
        ? [{ organizationId: null, permissions: platformPerms as PermissionENUM[] }]
        : []),
    ];
  },
}));
import * as authMock from '@/auth/authStore';
const setPermissions = (perms: string[], platformPerms?: string[]) =>
  (authMock as unknown as { __setPermissions: (p: string[], pp?: string[]) => void }).__setPermissions(
    perms,
    platformPerms,
  );

// jsdom's DragEvent defines `dataTransfer` as a getter-only accessor, so
// fireEvent.drop(target, { dataTransfer: {...} }) silently fails to attach it
// (Object.assign onto a getter-only prop is a no-op in sloppy mode). Build
// the event by hand and force the property, per the testing-library drag
// recipe: https://testing-library.com/docs/example-drag/
// `buildOnDrop` is globally stubbed to a no-op above (most tests don't care
// about drag-and-drop and the real implementation needs jsdom DragEvent/
// DataTransfer support the test environment doesn't provide). For the tests
// below, which need a genuine "user dropped a new node" state change,
// mockImplementationOnce swaps in a minimal real-ish drop for exactly one
// call — self-cleaning, so it can't leak the override into other tests.
function primeNextDrop(componentId: string): void {
  vi.mocked(buildOnDrop).mockImplementationOnce((deps) => () => {
    deps.setNodes((nds) =>
      nds.concat({
        id: `dropped-${componentId}`,
        position: { x: 0, y: 0 },
        data: { componentId },
      }),
    );
    deps.setDirty(true);
  });
}

// ------------------------------------------------------------------
// Test fixtures
// ------------------------------------------------------------------
const emptyGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };

const emptyFlow = {
  flowId: 'f',
  organizationId: 'o',
  name: 'F',
  isActive: true,
  draftVersionId: 'v1',
  publishedVersionId: 'v1',
  isLocked: false,
  lockedByUserId: null,
  lockedAt: null,
  draftVersion: { flowVersionId: 'v1', versionNumber: 1, data: emptyGraph },
  publishedVersion: { flowVersionId: 'v1', versionNumber: 1, data: emptyGraph },
};

const flowWithNode = {
  ...emptyFlow,
  draftVersion: {
    flowVersionId: 'v1',
    versionNumber: 1,
    data: {
      nodes: [
        { id: 'n1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'test.comp' }, selected: true },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
};

const flowWithAuthNode = {
  ...emptyFlow,
  draftVersion: {
    flowVersionId: 'v1',
    versionNumber: 1,
    data: {
      nodes: [
        {
          id: 'n-auth',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'slack.post_message', botToken: 'sec-1', channel: '#general' },
          selected: true,
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
};

// A flow with a DataMapper whose `source` input is wired to an upstream vertex
// but whose stored source.kind is still 'sample' and has no authored mappings —
// the exact shape applyUpstreamFlipOnLoad migrates on load. After load the
// in-memory graph diverges from the persisted graph, so the canvas must be
// dirty (so an explicit Save persists the migrated 'upstream' shape).
const emptyTree = { kind: 'object', optional: false, fields: {} };
const flowEligibleForUpstreamFlip = {
  ...emptyFlow,
  draftVersion: {
    flowVersionId: 'v1',
    versionNumber: 1,
    data: {
      nodes: [
        {
          id: 'http-1',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'http.request' },
        },
        {
          id: 'dm-1',
          type: 'component',
          position: { x: 200, y: 0 },
          data: {
            componentId: 'core.data-mapper',
            config: {
              mode: 'manual',
              source: { kind: 'sample', data: null, inferred: emptyTree },
              target: { kind: 'manual', inferred: emptyTree },
              mappings: [],
              dynamicFields: [],
              outputMode: 'single',
              errorMode: 'fail',
              cacheMode: 'byHash',
            },
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'http-1', sourceHandle: 'result', target: 'dm-1', targetHandle: 'source' },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
};

// Two same-vendor (acme) connector-instance nodes: one already assigned to
// instance 'ci-1', one unassigned. On first load the auto-inherit consensus
// effect sees both as "new" (seen-set empty) and, because the assigned siblings
// agree on a single instance id, would auto-fill the unassigned node and mark
// the canvas dirty — purely from loading. W13 seeds the seen-set on load so the
// initial targets are NOT treated as new, leaving the canvas clean.
const flowWithConsensusTargets = {
  ...emptyFlow,
  draftVersion: {
    flowVersionId: 'v1',
    versionNumber: 1,
    data: {
      nodes: [
        {
          id: 'ci-assigned',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'acme.do_thing', connection: 'ci-1' },
        },
        {
          id: 'ci-unassigned',
          type: 'component',
          position: { x: 200, y: 0 },
          data: { componentId: 'acme.do_thing' },
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  },
};

const wrap = (ui: React.ReactNode, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => {
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/flows/f']}>
        <Routes>
          <Route path="/flows/:id" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

// ------------------------------------------------------------------
// Tests
// ------------------------------------------------------------------
describe('FlowsCanvasPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastPaletteProps = null;
    lastSaveAsTemplateFlow = null;
    lastReactFlowProps = {};
    updateFlowMutateAsync.mockResolvedValue({});
    // Clear any assistant snapshot left over from a prior test so live-apply
    // assertions start from a clean store.
    useAssistantStore.getState().setLatestFlowSnapshot(null);
    // Reset toasts so the Cmd+S lock-toast assertions don't see bleed-through.
    useAlertStore.setState({ alerts: [] });
    // A declared reload leaking into the next test would let a version change
    // clobber a dirty canvas there — exactly what these tests check for.
    resetReseedIntents();
    useComponentAssistStore.getState().close();
  });

  // The only place that still has the secrets of a new flow's triggers (svc-056-01, web-907-05).
  it('takes the trigger secrets that wait for its flow, and only for that', async () => {
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    setPermissions(['FLOW_EDIT']); // else there is no palette, which reads them here
    keepForCanvas('f', [{ vertexId: 'hook', signingSecret: 'sign' }]);
    keepForCanvas('g', [{ vertexId: 'other', signingSecret: 'x' }]);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');
    expect(paletteSecrets('hook')).toEqual({ signing: 'sign' });
    expect(paletteSecrets('other')).toBeUndefined();
    expect(capturedActiveValues.at(-1)).toBe(true); // shown once: it asks before the canvas is left (web-924-05)
    expect(waitingFor('f')).toEqual([]);
    forget('g');
  });

  it('hides the secrets in a proposal by what the component declares, a key file included (web-908-05, web-908-06)', async () => {
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    setPermissions(['FLOW_EDIT']);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('mock-node-n1');
    const patch = { object_key: 'exports/report.csv', signing: 'x1', certificate: 'x2' };
    act(() => useComponentAssistStore.setState({ openVertexId: 'n1', proposal: { callId: 'c', patch, rationale: 'r' } }));
    const dialog = await screen.findByRole('dialog', { name: /assist/i });
    expect(dialog.querySelector('pre')).toHaveTextContent('{ "object_key": "exports/report.csv", "signing": "[redacted]", "certificate": "[redacted]" }');
    act(() => useComponentAssistStore.getState().close());
  });

  it("sends the step's settings with the question, also those that are not saved yet (web-027-04)", async () => {
    const bodies: Array<{ vertexId: string; userPrompt: string; settings?: Record<string, unknown> }> = [];
    server.use(http.post('*/component-assist/stream', async ({ request }) => {
      bodies.push((await request.json()) as (typeof bodies)[number]);
      return HttpResponse.json({ code: 'assist_disabled', message: 'x' }, { status: 403 });
    }));
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    setPermissions(['FLOW_EDIT']);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('mock-node-n1');
    const user = userEvent.setup();
    act(() => useComponentAssistStore.setState({ openVertexId: 'n1', proposal: { callId: 'c', patch: { object_key: 'exports/new.csv' }, rationale: 'r' } }));
    await user.click(await screen.findByRole('button', { name: /^apply$/i }));
    act(() => useComponentAssistStore.setState({ openVertexId: 'n1', proposal: null, error: null, userPrompt: 'shorter' }));
    await user.click(await screen.findByRole('button', { name: /^ask$/i }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ vertexId: 'n1', userPrompt: 'shorter', settings: { object_key: 'exports/new.csv' } });
    act(() => useComponentAssistStore.getState().close());
  });

  it('shows Save button only when caller has FLOW_EDIT', async () => {
    // The pill's Save CTA only renders while the canvas is dirty (Task 11
    // deliberate behavior change — hidden, not disabled, when clean). Use the
    // upstream-flip fixture so the canvas is genuinely dirty on load, keeping
    // this test's original intent (Save is gated by FLOW_EDIT) meaningful:
    // even a dirtied graph shows no Save CTA without edit permission, because
    // deriveToolbarModel resolves lifecycle to 'readOnly' (which wins over
    // 'editing') whenever isReadOnly is true.
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowEligibleForUpstreamFlip);

    setPermissions([]);
    const { unmount } = render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');
    expect(screen.queryByTestId('save-button')).toBeNull();
    unmount();

    setPermissions(['FLOW_EDIT']);
    render(wrap(<FlowsCanvasPage />));
    await waitFor(() => expect(screen.getByTestId('save-button')).toBeInTheDocument());
  });

  it('hands SaveAsTemplateModal the graph that svc stores: the published one, if there is one (web-029-01)', async () => {
    setPermissions(['FLOW_EDIT'], ['TEMPLATE_CREATE_PLATFORM']);
    const version = (flowVersionId: string) => ({ flowVersionId, versionNumber: 1, data: { nodes: [{ id: flowVersionId, position: { x: 0, y: 0 }, data: {} }], edges: [] } });
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...emptyFlow, draftVersionId: 'draft', draftVersion: version('draft'), publishedVersionId: 'published', publishedVersion: version('published'),
    });
    render(wrap(<FlowsCanvasPage />));
    await waitFor(() => expect(lastSaveAsTemplateFlow?.data?.nodes).toMatchObject([{ id: 'published' }]));
    expect(lastSaveAsTemplateFlow?.hasUnpublishedChanges).toBe(true);
  });

  it("hands SaveAsTemplateModal the flow's description so its prefill can fire", async () => {
    setPermissions(['FLOW_EDIT'], ['TEMPLATE_CREATE_PLATFORM']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...emptyFlow,
      description: 'Nightly Stripe reconciliation',
    });

    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');

    await waitFor(() => expect(lastSaveAsTemplateFlow).not.toBeNull());
    expect(lastSaveAsTemplateFlow).toMatchObject({
      flowId: 'f',
      organizationId: 'o',
      description: 'Nightly Stripe reconciliation',
    });
  });

  it('shows no Save CTA when clean — status chip reads Published', async () => {
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');
    expect(screen.queryByTestId('save-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Published');
  });

  it('marks the steps that svc says never run, and only those, once the flow is published', async () => {
    setPermissions(['FLOW_EDIT', 'FLOW_PUBLISH']);
    const node = flowWithNode.draftVersion.data.nodes[0];
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...flowWithNode,
      publishedVersionId: 'v0',
      draftVersion: {
        ...flowWithNode.draftVersion,
        data: { ...flowWithNode.draftVersion.data, nodes: [node, { ...node, id: 'n2', selected: false }] },
      },
    });
    // Not through msw: the mocked auth store lacks what the client's interceptors read.
    const post = vi.spyOn(client, 'post').mockResolvedValueOnce(axiosResponse({
      flowId: 'f', publishedVersionId: 'v1', publishedVersionNumber: 1, publishedAt: '2026-05-01T00:00:00Z',
      warnings: [{ code: 'STEP_NEVER_RUNS', nodeId: 'n2', inputNames: [] }],
    }));
    render(wrap(<FlowsCanvasPage />));
    expect(await screen.findByTestId('mock-node-n2')).toHaveAttribute('data-never-runs', 'false');
    fireEvent.click(await screen.findByTestId('publish-button'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^publish$/i }));
    await waitFor(() => expect(screen.getByTestId('mock-node-n2')).toHaveAttribute('data-never-runs', 'true'));
    expect(post).toHaveBeenCalledWith('/organizations/o/flows/f/publish', { expectedVersionId: 'v1' });
    post.mockRestore();
    expect(screen.getByTestId('mock-node-n1')).toHaveAttribute('data-never-runs', 'false');
  });

  it('with the default mocked flow (clean, published), pill-container exists and contains run-button', async () => {
    setPermissions(['FLOW_EDIT', 'FLOW_EXECUTE']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    render(wrap(<FlowsCanvasPage />));
    const pillContainer = await screen.findByTestId('pill-container');
    expect(pillContainer).toBeInTheDocument();
    expect(screen.getByTestId('run-button')).toBeInTheDocument();
  });

  it('marks the canvas dirty when the on-load upstream flip mutates the graph', async () => {
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowEligibleForUpstreamFlip);
    render(wrap(<FlowsCanvasPage />));
    const btn = await screen.findByTestId('save-button');
    // The flip changed dm-1.source.kind 'sample' → 'upstream', so the graph is
    // dirty and Save is enabled (labelled "Save", not "Saved").
    await waitFor(() => expect(btn).toBeEnabled());
    expect(btn).toHaveTextContent('Save');
  });

  it('does not mark the canvas dirty when auto-inherit consensus runs on first load', async () => {
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithConsensusTargets);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');
    // Both connector-instance nodes are present from the persisted graph. The
    // consensus effect must treat them as the initial baseline — not as newly
    // added targets — so it neither auto-fills the unassigned one nor dirties
    // the canvas. No Save CTA renders and the status chip stays "Published".
    await screen.findByTestId('mock-node-ci-unassigned');
    // Give the consensus effect a chance to (incorrectly) fire before asserting.
    await waitFor(() => expect(screen.getByTestId('mock-node-ci-assigned')).toBeInTheDocument());
    expect(screen.queryByTestId('save-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('pill-status-chip')).toHaveTextContent('Published');
  });

  it('does not clobber in-flight edits when an assistant snapshot arrives with a node editor open', async () => {
    setPermissions(['FLOW_EDIT']);
    // flowWithNode renders node n1 (selected: true → NodeEditorPanel open).
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    render(wrap(<FlowsCanvasPage />));
    // Wait for the loaded node to render.
    await screen.findByTestId('mock-node-n1');

    // Push an assistant snapshot with a DIFFERENT node while the panel is open.
    act(() => {
      useAssistantStore.getState().setLatestFlowSnapshot({
        nodes: [
          { id: 'n-snap', type: 'component', position: { x: 50, y: 50 }, data: { componentId: 'test.snap' } },
        ],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      } as never);
    });

    // The live-apply must be skipped: the user's node survives and the
    // snapshot's node is NOT applied over their in-flight edit.
    await waitFor(() => expect(screen.getByTestId('mock-node-n1')).toBeInTheDocument());
    expect(screen.queryByTestId('mock-node-n-snap')).toBeNull();
  });

  it('does not register a beforeunload handler when caller cannot edit', async () => {
    setPermissions([]);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    const addSpy = vi.spyOn(window, 'addEventListener');
    render(wrap(<FlowsCanvasPage />));
    await waitFor(() => expect(getFlow).toHaveBeenCalled());
    expect(addSpy.mock.calls.find(([type]) => type === 'beforeunload')).toBeUndefined();
    addSpy.mockRestore();
  });

  it('opens NodeEditorPanel when a single node is selected', async () => {
    setPermissions(['FLOW_EDIT']);
    // flowWithNode already has n1 with selected: true
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');

    await waitFor(() =>
      expect(screen.getByTestId('node-editor-panel')).toBeInTheDocument(),
    );
    // Default tab is Config — non-advanced URL field is rendered
    expect(screen.getByText('URL')).toBeInTheDocument();
  });

  it('closes NodeEditorPanel when the × button is clicked', async () => {
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    render(wrap(<FlowsCanvasPage />));
    await screen.findByTestId('pill-container');

    await waitFor(() =>
      expect(screen.getByTestId('node-editor-panel')).toBeInTheDocument(),
    );

    const closeBtn = screen.getByRole('button', { name: /close editor/i });
    await act(async () => { closeBtn.click(); });
    await waitFor(() =>
      expect(screen.queryByTestId('node-editor-panel')).not.toBeInTheDocument(),
    );
  });

  // ------------------------------------------------------------------
  // Task 21: StopButton tests
  // ------------------------------------------------------------------

  it('stop button is hidden when runStatus is idle', async () => {
    mockRunStatus = 'idle';
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    render(wrap(<FlowsCanvasPage />));
    await waitFor(() => expect(getFlow).toHaveBeenCalled());
    expect(screen.queryByTestId('stop-button')).toBeNull();
  });

  // WEB-SEC-009: a viewer with FLOW_EDIT but NOT FLOW_EXECUTE must not see
  // the Stop control on an in-flight run — previously StopButton had no
  // permission gate at all. Uses the explicit ?run=fr-1 MemoryRouter setup
  // (not the `wrap()` helper, which omits it) so activeFlowRunId is actually
  // set — otherwise this would pass trivially without exercising the
  // permission gate at all (activeFlowRunId null already hides the button).
  it('stop button is hidden when running without FLOW_EXECUTE (WEB-SEC-009)', async () => {
    mockRunStatus = 'running';
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/flows/f?run=fr-1']}>
          <Routes>
            <Route path="/flows/:id" element={<FlowsCanvasPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByTestId('react-flow');
    expect(screen.queryByTestId('stop-button')).toBeNull();
  });

  it('stop button is visible when runStatus is running (requires active run id)', async () => {
    mockRunStatus = 'running';
    // WEB-SEC-009: StopButton now also requires FLOW_EXECUTE (it's a run
    // control, not an edit action) — grant both so this test still exercises
    // "visible when running", not the separate permission gate.
    setPermissions(['FLOW_EDIT', 'FLOW_EXECUTE']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    // Pass ?run=fr-1 in the URL so activeFlowRunId is set
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/flows/f?run=fr-1']}>
          <Routes>
            <Route path="/flows/:id" element={<FlowsCanvasPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // Wait for the canvas to render (react-flow div appears when loading resolves)
    await screen.findByTestId('react-flow');
    expect(screen.getByTestId('stop-button')).toBeInTheDocument();
  });

  it('stop button click calls cancelRun with orgId and activeFlowRunId', async () => {
    mockRunStatus = 'running';
    // WEB-SEC-009: FLOW_EXECUTE is required to see/click Stop.
    setPermissions(['FLOW_EDIT', 'FLOW_EXECUTE']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/flows/f?run=fr-42']}>
          <Routes>
            <Route path="/flows/:id" element={<FlowsCanvasPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByTestId('react-flow');
    const stopBtn = screen.getByTestId('stop-button');
    await act(async () => { fireEvent.click(stopBtn); });
    expect(cancelRun).toHaveBeenCalledWith('o', 'fr-42');
  });

  it('NodeEditorPanel still opens alongside StopButton during a run', async () => {
    mockRunStatus = 'running';
    // WEB-SEC-009: FLOW_EXECUTE is required to see the Stop control this
    // test asserts on.
    setPermissions(['FLOW_EDIT', 'FLOW_EXECUTE']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/flows/f?run=fr-1']}>
          <Routes>
            <Route path="/flows/:id" element={<FlowsCanvasPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByTestId('stop-button');
    await waitFor(() =>
      expect(screen.getByTestId('node-editor-panel')).toBeInTheDocument(),
    );
  });

  // ------------------------------------------------------------------
  // NodeEditorPanel + run wiring
  // ------------------------------------------------------------------
  describe('node editor + run wiring', () => {
    it('does not show the Output tab when there is no active run', async () => {
      mockRunStatus = 'idle';
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
      render(wrap(<FlowsCanvasPage />));
      await waitFor(() =>
        expect(screen.getByTestId('node-editor-panel')).toBeInTheDocument(),
      );
      expect(screen.queryByRole('button', { name: /Output/ })).toBeNull();
    });

    it('renders RunErrorPill only when status is failed/timed_out and a run is active', async () => {
      mockRunStatus = 'failed';
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f?run=fr-1']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('react-flow');
      expect(screen.getByTestId('run-error-pill')).toBeInTheDocument();
    });

    it('does not render RunErrorPill when no run is active', async () => {
      mockRunStatus = 'failed';
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('react-flow');
      expect(screen.queryByTestId('run-error-pill')).toBeNull();
    });
  });

  // ------------------------------------------------------------------
  // Settings drawer (replaces the old standalone Flow info modal)
  // ------------------------------------------------------------------
  describe('Settings drawer', () => {
    it('opens via the Flow settings gear and shows Info tab content with current values', async () => {
      setPermissions(['FLOW_EDIT']);
      const flowWithDesc = {
        ...emptyFlow,
        name: 'My Test Flow',
        description: 'A description',
      };
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithDesc);

      render(wrap(<FlowsCanvasPage />));
      fireEvent.click(await screen.findByRole('button', { name: /flow settings/i }));
      expect(await screen.findByRole('dialog', { name: /flow settings/i })).toBeInTheDocument();
      expect(screen.getByDisplayValue('My Test Flow')).toBeInTheDocument();
      expect(screen.getByDisplayValue('A description')).toBeInTheDocument();
    });
  });

  // ------------------------------------------------------------------
  // Task C4: Palette selection wiring
  // ------------------------------------------------------------------
  describe('Palette selection wiring', () => {
    it('passes selectedNodes (filtered to node.selected) and manifestsById to Palette', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);

      render(wrap(<FlowsCanvasPage />));
      await waitFor(() => expect(getFlow).toHaveBeenCalled());
      await waitFor(() => expect(lastPaletteProps).not.toBeNull());

      // flowWithNode has one selected node (n1)
      expect(lastPaletteProps?.selectedNodes?.map((n) => n.id)).toEqual(['n1']);
      // manifestsById should be the manifest map (covers test.comp at minimum)
      expect(lastPaletteProps?.manifestsById?.has('test.comp')).toBe(true);
    });

    it('passes empty selectedNodes when no nodes are selected', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);

      render(wrap(<FlowsCanvasPage />));
      await waitFor(() => expect(getFlow).toHaveBeenCalled());
      await waitFor(() => expect(lastPaletteProps).not.toBeNull());

      expect(lastPaletteProps?.selectedNodes ?? []).toHaveLength(0);
    });

    it('does not render save button in read-only mode', async () => {
      setPermissions(['FLOW_EDIT']);
      const lockedFlowWithAuthNode = {
        ...flowWithAuthNode,
        isLocked: true,
        lockedByUserId: 'other-user',
      };
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(lockedFlowWithAuthNode);

      render(wrap(<FlowsCanvasPage />));

      await waitFor(() => expect(getFlow).toHaveBeenCalled());
      expect(screen.queryByTestId('save-button')).toBeNull();
    });
  });

  // ------------------------------------------------------------------
  // web-041-02 / 046-01 / 063-02: a finished run stays on the canvas
  // ------------------------------------------------------------------
  describe('a finished run', () => {
    async function open(status: typeof mockRunStatus) {
      mockRunStatus = status;
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
      let search = '';
      function LocationProbe() {
        search = useLocation().search;
        return null;
      }
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={['/flows/f?run=fr-1']}>
            <LocationProbe />
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('react-flow');
      // Let effects and navigation settle.
      await act(() => new Promise((r) => setTimeout(r, 50)));
      return () => search;
    }

    it('keeps its error until the user puts it away', async () => {
      const search = await open('failed');
      expect(search()).toBe('?run=fr-1');
      expect(screen.getByTestId('run-error-pill')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Hide this run' }));
      expect(search()).toBe('');
      expect(screen.queryByTestId('run-error-pill')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Hide this run' })).toBeNull();
    });

    it('that succeeded stays too, and a run that goes on cannot be put away', async () => {
      const search = await open('succeeded');
      expect(search()).toBe('?run=fr-1');
      expect(screen.getByRole('button', { name: 'Hide this run' })).toBeInTheDocument();
      cleanup();
      await open('running');
      expect(screen.queryByRole('button', { name: 'Hide this run' })).toBeNull();
    });
  });

  // ------------------------------------------------------------------
  // Cmd+S keyboard shortcut — fresh lock state (no stale closure)
  // ------------------------------------------------------------------
  describe('Cmd+S keyboard shortcut', () => {
    it('uses fresh lock state in the save toast after a lock owner is learned post-mount', async () => {
      setPermissions(['FLOW_EDIT']);
      // Mount unlocked: the keyboard handler registers (isReadOnly === false)
      // and lockedByUserId is null.
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
      // The server already holds the lock for someone else; the save PATCH 409s.
      const lockErr = { response: { data: { code: 'FLOW_LOCKED' } } };
      updateFlowMutateAsync.mockRejectedValue(lockErr);

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('pill-container');

      // A refetch learns the current lock owner. isLocked stays false so the
      // canvas keeps the Save affordance + keyboard handler (isReadOnly false)
      // while lockedByName changes from null → 'late-locker'. With the stale
      // closure bug the keydown effect (deps omit lockedByName) never re-ran,
      // so the catch-branch toast showed the stale null → 'another user'.
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...emptyFlow,
        isLocked: false,
        lockedByUserId: 'u-late',
        lockedByName: 'late-locker',
      });
      await act(async () => {
        await qc.invalidateQueries({ queryKey: ['flow', 'o', 'f'] });
      });

      // Fire Cmd+S — the registered handler must observe the FRESH lock owner.
      await act(async () => {
        fireEvent.keyDown(document, { key: 's', metaKey: true });
        // let the rejected PATCH settle so the catch-branch toast pushes
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() =>
        expect(
          useAlertStore.getState().alerts.some((a) =>
            a.title.includes('late-locker'),
          ),
        ).toBe(true),
      );
      // The stale fallback string must NOT appear.
      expect(
        useAlertStore.getState().alerts.some((a) => a.title.includes('another user')),
      ).toBe(false);
    });
  });

  // ------------------------------------------------------------------
  // WEB-BUG-001: a content-unchanged flow refetch (e.g. Lock toggle) must not
  // clobber unsaved canvas edits or reset dirty.
  // ------------------------------------------------------------------
  describe('flow-load seed effect vs. a content-unchanged refetch', () => {
    it('preserves a dropped node and dirty state across a Lock-toggle-style refetch', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByTestId('react-flow');
      // Clean load: exactly the one persisted node, no Save CTA (hidden while clean).
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(1);
      expect(screen.queryByTestId('save-button')).not.toBeInTheDocument();

      // Simulate the user dropping a new component onto the canvas —
      // in-flight, unsaved work the flow query knows nothing about.
      const dropTarget = screen.getByTestId('flow-canvas-drop');
      primeNextDrop('test.comp');
      await act(async () => {
        fireEvent.drop(dropTarget);
      });

      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));
      expect(screen.getByTestId('save-button')).toHaveTextContent('Save');

      // A Lock toggle invalidates the flow query; useLockFlow's server
      // response changes isLocked/lockedByUserId but NOT
      // draftVersionId/publishedVersionId — the underlying graph is
      // unchanged. Before the fix, this refetch re-ran the seed effect and
      // silently replaced the canvas with the (still one-node) persisted
      // graph, discarding the drop and resetting dirty to false.
      // lockedByUserId matches the mocked auth user (empty string, since
      // this test's authStore mock carries no `user`), so isLockedByMe is
      // true and the canvas stays editable — isolating the assertion to the
      // seed-effect bug rather than the separate isLockedByOther read-only path.
      const lockToggle = screen.getByTestId('lock-toggle');
      const titleBeforeLock = lockToggle.getAttribute('title');
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...flowWithNode,
        isLocked: true,
        lockedByUserId: '',
      });
      await act(async () => {
        await qc.invalidateQueries({ queryKey: ['flow', 'o', 'f'] });
      });

      // Confirm the refetch's fresh isLocked value actually reached a commit
      // (TanStack Query's observer notification needs a real timer tick to
      // flush here; waitFor's real-timer polling absorbs that) before
      // asserting on the canvas state that same commit produced — otherwise
      // a no-op wait would trivially "pass" without exercising the refetch.
      await waitFor(() =>
        expect(screen.getByTestId('lock-toggle').getAttribute('title')).not.toBe(titleBeforeLock),
      );
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
      expect(screen.getByTestId('save-button')).toHaveTextContent('Save');
    });

    it('DOES reload the canvas when the version identity changes (Revert), even while dirty', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByTestId('react-flow');
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(1);

      // Make an unsaved edit (dirty=true), then invalidate with a flow whose
      // draftVersionId/publishedVersionId actually changed — mirroring what
      // VersionHistoryPanel's useRevertFlow does server-side (repoints both
      // pointers at the target version). Reverting is an explicit request to
      // discard local edits and load the server's (reverted) graph, so the
      // seed effect MUST still apply even though the canvas is dirty.
      const dropTarget = screen.getByTestId('flow-canvas-drop');
      primeNextDrop('test.comp');
      await act(async () => {
        fireEvent.drop(dropTarget);
      });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));
      expect(screen.getByTestId('save-button')).toHaveTextContent('Save');

      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...flowWithNode,
        draftVersionId: 'v2',
        publishedVersionId: 'v2',
        draftVersion: {
          flowVersionId: 'v2',
          versionNumber: 2,
          data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
        },
      });
      // What useRevertFlow's onMutate does before its invalidation — the
      // declaration is the only thing that distinguishes this from another
      // editor's save landing, which must NOT clobber (see the test below).
      markReseedIntent('f', 'v2', 'revert');
      await act(async () => {
        await qc.invalidateQueries({ queryKey: ['flow', 'o', 'f'] });
      });

      // The reverted (empty) graph replaced the dirty canvas, and dirty was
      // cleared — matching handleDiscard's own "load server state" contract.
      // No Save CTA renders once clean (hidden, not disabled).
      await waitFor(() => expect(screen.queryAllByTestId(/^mock-node-/)).toHaveLength(0));
      await waitFor(() => expect(screen.queryByTestId('save-button')).not.toBeInTheDocument());
    });

    it('does NOT reload when the version changes with no reload declared — raises the conflict instead', async () => {
      // WEB-BUG-0XX: byte-for-byte the sequence above minus the declaration.
      // This is another editor saving while this user has unsaved work, which
      // used to be indistinguishable from a Revert and silently replaced the
      // whole graph.
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByTestId('react-flow');
      const dropTarget = screen.getByTestId('flow-canvas-drop');
      primeNextDrop('test.comp');
      await act(async () => {
        fireEvent.drop(dropTarget);
      });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));

      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...flowWithNode,
        draftVersionId: 'v2',
        publishedVersionId: 'v2',
        draftVersion: {
          flowVersionId: 'v2',
          versionNumber: 2,
          data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
        },
      });
      await act(async () => {
        await qc.invalidateQueries({ queryKey: ['flow', 'o', 'f'] });
      });

      // The user is told, and asked. Nothing was taken from them to do it.
      await screen.findByText('This flow changed while you were editing');
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
      expect(screen.getByTestId('save-button')).toHaveTextContent('Save');

      // "Keep editing" is the default and does nothing at all.
      fireEvent.click(screen.getByText('Keep editing'));
      await waitFor(() =>
        expect(screen.queryByText('This flow changed while you were editing')).not.toBeInTheDocument(),
      );
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
    });
  });

  describe('a save that is refused while the version of the assistant is loaded already', () => {
    async function openConflict() {
      setPermissions(['FLOW_EDIT']);
      vi.mocked(getFlow).mockResolvedValue(flowWithNode as never);
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('react-flow');
      primeNextDrop('test.comp');
      await act(async () => {
        fireEvent.drop(screen.getByTestId('flow-canvas-drop'));
      });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));
      updateFlowMutateAsync.mockImplementationOnce(async () => {
        vi.mocked(getFlow).mockResolvedValue({
          ...flowWithNode,
          draftVersionId: 'v2',
          draftVersion: { flowVersionId: 'v2', versionNumber: 2, data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } },
        } as never);
        await qc.invalidateQueries({ queryKey: ['flow', 'o', 'f'] });
        throw Object.assign(new Error('409'), { response: { status: 409, data: { code: 'FLOW_VERSION_STALE', currentVersionId: 'v2' } } });
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('save-button'));
      });
      await screen.findByText('Someone else saved this flow');
    }

    it('loads that version when the edits are discarded (web-915-01)', async () => {
      await openConflict();
      fireEvent.click(screen.getByText('Discard mine, load theirs'));
      await waitFor(() => expect(screen.queryAllByTestId(/^mock-node-/)).toHaveLength(0));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.queryByTestId('save-button')).not.toBeInTheDocument();
    });

    it.each(['Overwrite their version', 'Keep editing'])('asks no second time after "%s" (web-915-02)', async (answer) => {
      await openConflict();
      if (answer !== 'Keep editing') updateFlowMutateAsync.mockResolvedValueOnce({ draftVersionId: 'v3' });
      await act(async () => {
        fireEvent.click(screen.getByText(answer));
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
      if (answer !== 'Keep editing') expect(updateFlowMutateAsync).toHaveBeenLastCalledWith(expect.objectContaining({ expectedVersionId: 'v2' }));
    });
  });

  // ------------------------------------------------------------------
  // WC-1 / WC-14: handleSave 422 validation error path
  // ------------------------------------------------------------------
  describe('handleSave 422 validation errors and generic error toast', () => {
    it('shows a per-validation-error alert when save rejects with 422 + errors array', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);

      // Mock the save to reject with a 422 carrying a ValidationError[]
      const validationErr = {
        response: {
          data: {
            errors: [
              {
                code: 'TEMPLATE_PARSE_ERROR',
                nodeId: 'abc12345xyz',
                inputName: 'prompt',
                offset: 5,
                message: 'unexpected token',
              },
              {
                code: 'MISSING_REQUIRED_INPUT',
                nodeId: 'n1',
                inputName: 'apiKey',
              },
            ],
          },
        },
      };
      updateFlowMutateAsync.mockRejectedValue(validationErr);

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      // Wait for canvas to load
      await screen.findByTestId('pill-container');

      // Fire Cmd+S — triggers handleSave
      await act(async () => {
        fireEvent.keyDown(document, { key: 's', metaKey: true });
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        const alerts = useAlertStore.getState().alerts;
        // Should have one alert per validation error (2 total).
        // The formatValidationError function converts the code to a t()-keyed string.
        // In tests, i18n returns the key itself, so check that both alerts are present.
        expect(alerts.length).toBeGreaterThanOrEqual(2);
        const titles = alerts.map((a) => a.title);
        // Both alerts must be error-variant (pushed by formatValidationError path)
        expect(alerts.every((a) => a.variant === 'error')).toBe(true);
        // No alert should contain the generic error key (wrong branch)
        expect(titles.some((t) => t.includes('saveError.generic'))).toBe(false);
        // A step is called what the canvas calls it (web-911-07)
        expect(titles.some((t) => t.includes('Test Comp') && t.includes('apiKey'))).toBe(true);
      });
    });

    it('shows a generic error toast when save rejects with a non-422 non-FLOW_LOCKED error', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);

      // Generic network error — no code, no errors array
      const networkErr = new Error('Network Error');
      updateFlowMutateAsync.mockRejectedValue(networkErr);

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByTestId('pill-container');

      await act(async () => {
        fireEvent.keyDown(document, { key: 's', metaKey: true });
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        const alerts = useAlertStore.getState().alerts;
        // The generic toast must be pushed (canvas.saveError.generic translation key), and it alone
        expect(alerts.filter((a) => a.variant === 'error')).toHaveLength(1);
        // No FLOW_LOCKED or validation-error specific title
        expect(alerts.some((a) => a.title.includes('FLOW_LOCKED'))).toBe(false);
      });
    });

    it('names the step whose secret svc refuses for a flow (svc-944-05)', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...flowWithNode,
        draftVersion: { ...flowWithNode.draftVersion, data: { ...flowWithNode.draftVersion.data, nodes: [{ ...flowWithNode.draftVersion.data.nodes[0]!, data: { componentId: 'test.comp', inputs: { apiKey: 'secret-1' } } }] } },
      });

      updateFlowMutateAsync.mockRejectedValue(makeAxiosError(422, { message: 'One or more secrets belong to a connection', invalidSecretRefIds: ['secret-1'] }));

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await screen.findByTestId('pill-container');

      await act(async () => {
        fireEvent.keyDown(document, { key: 's', metaKey: true });
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => {
        const alerts = useAlertStore.getState().alerts;
        expect(alerts.map((a) => a.title)).toEqual([expect.stringMatching(/secretNotForFlow.*Test Comp|Test Comp.*secret/)]);
      });
    });
  });
  // ------------------------------------------------------------------
  // W9.4 / WEB-BUG-004 — optimistic-lock 409 (FLOW_VERSION_STALE)
  // ------------------------------------------------------------------
  describe('save conflict (FLOW_VERSION_STALE)', () => {
    const staleErr = {
      response: {
        data: {
          code: 'FLOW_VERSION_STALE',
          currentVersionId: 'v2-theirs',
          currentVersionNumber: 2,
          updatedByUserId: 'other-user',
          updatedAt: '2026-08-03T12:00:00.000Z',
        },
      },
    };

    const renderCanvas = async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('pill-container');
      return qc;
    };

    const save = async () => {
      await act(async () => {
        fireEvent.keyDown(document, { key: 's', metaKey: true });
        await Promise.resolve();
        await Promise.resolve();
      });
    };

    beforeEach(() => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    });

    // THE regression that matters: a rejected save must not cost the user their
    // work. If this ever fails, the feature is doing the exact harm it exists to
    // prevent — losing the graph AND blaming the user for the conflict.
    it('leaves the in-memory graph completely untouched', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await renderCanvas();
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();

      await save();

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      // Assert the conflict path actually ran first — without this the
      // graph-unchanged assertion below is vacuous and would still pass if the
      // 409 handler did nothing at all.
      expect(await screen.findByText('Someone else saved this flow')).toBeInTheDocument();
      // The node the user was editing is still on the canvas.
      expect(screen.getByTestId('mock-node-n1')).toBeInTheDocument();
    });

    it('does NOT refetch the flow (a refetch would reseed the canvas and eat the work)', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await renderCanvas();
      const callsAfterLoad = (getFlow as ReturnType<typeof vi.fn>).mock.calls.length;

      await save();

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      expect((getFlow as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsAfterLoad);
    });

    it('sends the loaded version as expectedVersionId', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await renderCanvas();

      await save();

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      expect(updateFlowMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ expectedVersionId: 'v1' }));
    });

    it('opens the conflict dialog instead of a toast', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await renderCanvas();

      await save();

      expect(await screen.findByText('Someone else saved this flow')).toBeInTheDocument();
      // A toast would be dismissible and would take the recovery affordance with it.
      await waitFor(() => {
        const alerts = useAlertStore.getState().alerts;
        expect(alerts.some((a) => a.title.includes('saveError.generic'))).toBe(false);
      });
    });

    it('"Keep editing" dismisses without touching the graph', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await renderCanvas();
      await save();
      await screen.findByText('Someone else saved this flow');

      await act(async () => {
        fireEvent.click(screen.getByText('Keep editing'));
        await Promise.resolve();
      });

      await waitFor(() => expect(screen.queryByText('Someone else saved this flow')).not.toBeInTheDocument());
      expect(screen.getByTestId('mock-node-n1')).toBeInTheDocument();
    });

    it('"Overwrite" re-sends the same graph against the server version from the 409', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await renderCanvas();
      await save();
      await screen.findByText('Someone else saved this flow');
      updateFlowMutateAsync.mockClear();
      updateFlowMutateAsync.mockResolvedValue({ draftVersionId: 'v3-mine' });

      await act(async () => {
        fireEvent.click(screen.getByText('Overwrite their version'));
        await Promise.resolve();
        await Promise.resolve();
      });

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      expect(updateFlowMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ expectedVersionId: 'v2-theirs' }));
    });

    it('advances the token from the save RESPONSE, so a second save uses the new version', async () => {
      updateFlowMutateAsync.mockResolvedValue({ draftVersionId: 'v9-fresh' });
      await renderCanvas();

      await save();
      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ expectedVersionId: 'v1' })));
      updateFlowMutateAsync.mockClear();

      await save();

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      expect(updateFlowMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ expectedVersionId: 'v9-fresh' }));
    });

    // web-912-01
    const byAssistant = { nodes: [{ id: 'n-snap', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'test.comp' } }], edges: [] };
    const showStepOfAssistant = async () => {
      vi.mocked(getFlow).mockResolvedValue(emptyFlow as never);
      const qc = await renderCanvas();
      act(() => useAssistantStore.getState().setLatestFlowSnapshot(byAssistant as never));
      expect(await screen.findByTestId('mock-node-n-snap')).toBeInTheDocument();
      return qc;
    };

    it('says that it was the assistant when svc saved a turn of this user', async () => {
      const { data } = staleErr.response;
      updateFlowMutateAsync.mockRejectedValue({ response: { data: { ...data, updatedByUserId: '' /* the mocked user has no id */ } } });
      await showStepOfAssistant();
      await save();
      expect(await screen.findByText('The assistant changed this flow while you were editing')).toBeInTheDocument();
    });

    it('but not when it was somebody else', async () => {
      updateFlowMutateAsync.mockRejectedValue(staleErr);
      await showStepOfAssistant();
      await save();
      expect(await screen.findByText('Someone else saved this flow')).toBeInTheDocument();
    });

    it('saves after svc has saved an interrupted turn, and on top of it', async () => {
      updateFlowMutateAsync.mockReset().mockResolvedValue({});
      const qc = await showStepOfAssistant();
      const [, orgId] = qc.getQueryCache().find({ queryKey: ['flow'], exact: false })!.queryKey as string[];
      let saved!: () => void;
      setTurnBeingSaved(assistStreamKey(orgId!, 'f'), new Promise<void>((resolve) => { saved = resolve; }));
      await save();
      expect(updateFlowMutateAsync).not.toHaveBeenCalled();
      qc.setQueryData(['flow', orgId, 'f'], { ...emptyFlow, draftVersion: { flowVersionId: 'v-assistant', data: byAssistant } });
      saved();
      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ expectedVersionId: 'v-assistant' })));
    });

    it('does not open the conflict dialog for an unrelated error', async () => {
      updateFlowMutateAsync.mockRejectedValue({ response: { data: { code: 'SOMETHING_ELSE' } } });
      await renderCanvas();

      await save();

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      expect(screen.queryByText('Someone else saved this flow')).not.toBeInTheDocument();
    });
  });

  describe('a flow that cannot be loaded again (web-920-01)', () => {
    const getFlowMock = getFlow as ReturnType<typeof vi.fn>;
    const RELOAD_FAILED = "The flow couldn't be loaded again. What you see, with your changes, is still here.";
    const version = (id: string, nodes: unknown[]) => ({ ...flowWithNode, draftVersionId: id, draftVersion: { flowVersionId: id, versionNumber: 2, data: { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } } } });

    const load = async (flow: unknown = flowWithNode, permissions = ['FLOW_EDIT']) => {
      setPermissions(permissions);
      getFlowMock.mockResolvedValue(flow);
      const qc = new QueryClient({ queryCache: newQueryCache(), defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <RefusedBanner />
          <MemoryRouter initialEntries={['/flows/f']}>
            <Routes>
              <Route path="/flows/:id" element={<FlowsCanvasPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      await screen.findByTestId('react-flow');
      return { reload: () => act(() => qc.invalidateQueries({ queryKey: ['flow', 'o', 'f'] })) };
    };
    const edit = async (count: number) => {
      primeNextDrop('test.comp');
      fireEvent.drop(screen.getByTestId('flow-canvas-drop'));
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(count));
    };

    it('keeps the canvas and what was changed since the save, and is loaded with Retry', async () => {
      updateFlowMutateAsync.mockResolvedValue({ draftVersionId: 'v-saved' });
      const { reload } = await load();
      const canvas = screen.getByTestId('react-flow');
      await edit(2);
      fireEvent.keyDown(document, { key: 's', metaKey: true });
      await waitFor(() => expect(screen.queryByTestId('save-button')).not.toBeInTheDocument());
      await edit(3);
      const alerts = useAlertStore.getState().alerts.length;
      getFlowMock.mockRejectedValue(makeAxiosError(500));
      await reload();

      expect(await screen.findByText(RELOAD_FAILED)).toBeInTheDocument();
      expect(screen.getByTestId('react-flow')).toBe(canvas);
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(3);
      expect(screen.getByTestId('save-button')).toHaveTextContent('Save');
      expect(useAlertStore.getState().alerts).toHaveLength(alerts);

      getFlowMock.mockResolvedValue(version('v-saved', []));
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(screen.queryByText(RELOAD_FAILED)).not.toBeInTheDocument());
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(3);
      expect(screen.getByTestId('save-button')).toBeInTheDocument();
    });

    it('says why the steps have no fields when the components could not be loaded', async () => {
      const refetch = vi.fn();
      manifestsQuery = { data: undefined, isError: true, isFetching: false, error: makeAxiosError(403), refetch };
      try {
        await load();
        expect(screen.getByRole('alert')).toHaveTextContent(/The components could not be loaded, so the steps are shown without their fields/);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(refetch).toHaveBeenCalledTimes(1);
      } finally {
        manifestsQuery = { data: allManifests };
      }
    });

    it.each([[403, 'Failed to load flow.'], [404, "This flow isn't available"]])('does not stay after a %i, which is said (web-924-05)', async (status, words) => {
      const { reload } = await load();
      getFlowMock.mockRejectedValue(makeAxiosError(status));
      await reload();
      expect(await screen.findByText(words)).toBeInTheDocument();
      expect(screen.queryByTestId('react-flow')).not.toBeInTheDocument();
      expect(screen.queryByTestId(/^mock-node-/)).not.toBeInTheDocument();
    });

    describe('with unsaved changes, after a refusal', () => {
      const REFUSED = /You can no longer open this.*What is on the screen stays.*nothing on this page can be saved/;
      const refused = async (status: number) => {
        const { reload } = await load();
        await edit(2);
        getFlowMock.mockRejectedValue(makeAxiosError(status));
        await reload();
        await screen.findByText(REFUSED);
      };

      it.each([403, 404])('says so after a %i, and keeps the canvas, on which nothing can be changed or saved', async (status) => {
        await refused(status);
        const canvas = screen.getByTestId('react-flow');
        expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
        expect(screen.queryByTestId('save-button')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /publish/i })).not.toBeInTheDocument();
        fireEvent.keyDown(document, { key: 's', metaKey: true });
        expect(updateFlowMutateAsync).not.toHaveBeenCalled();
        expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

        let answer!: (error: unknown) => void;
        getFlowMock.mockReturnValue(new Promise((_, reject) => { answer = reject; }));
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(screen.getByRole('button', { name: /retry/i })).toBeDisabled());
        expect(screen.getByTestId('react-flow')).toBe(canvas);
        await act(async () => answer(makeAxiosError(status)));
        expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
        expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
      });

      it.each([403, 404])('keeps the text in a field that was not left yet, after a %i', async (status) => {
        const { reload } = await load();
        fireEvent.click(screen.getByTestId('mock-node-n1'));
        const field = () => [...document.querySelectorAll('textarea')].find((el) => el.className.includes('font-mono'))!;
        await waitFor(() => expect(field()).toBeDefined());
        await userEvent.type(field(), '12345');
        getFlowMock.mockRejectedValue(makeAxiosError(status));
        await reload();
        expect(await screen.findByText(REFUSED)).toBeInTheDocument();
        expect(field()).toHaveValue('12345');
        fireEvent.blur(field());
        expect(field()).toHaveValue('12345');

        getFlowMock.mockResolvedValue(flowWithNode);
        updateFlowMutateAsync.mockResolvedValue({ draftVersionId: 'v-saved' });
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        fireEvent.click(await screen.findByTestId('save-button'));
        await waitFor(() => expect(JSON.stringify(updateFlowMutateAsync.mock.calls)).toContain('12345'));
      });

      it.each(['after the save', 'while the save runs'])('does not keep what is saved when the refusal comes %s', async (when) => {
        const { reload } = await load();
        fireEvent.click(screen.getByTestId('mock-node-n1'));
        const field = () => [...document.querySelectorAll('textarea')].find((el) => el.className.includes('font-mono'))!;
        await waitFor(() => expect(field()).toBeDefined());
        await userEvent.type(field(), '12345');
        let answer!: (saved: object) => void;
        updateFlowMutateAsync.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        fireEvent.click(await screen.findByTestId('save-button'));
        await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
        getFlowMock.mockRejectedValue(makeAxiosError(403));
        if (when === 'after the save') await act(async () => answer({ draftVersionId: 'v-saved' }));
        await reload();
        if (when !== 'after the save') {
          expect(await screen.findByText(REFUSED)).toBeInTheDocument();
          await act(async () => answer({ draftVersionId: 'v-saved' }));
        }
        expect(await screen.findByText('Failed to load flow.', {}, { timeout: 4000 })).toBeInTheDocument();
      });

      it('does not take what an older flow is migrated to for a change of somebody who may only read it', async () => {
        const { reload } = await load(flowEligibleForUpstreamFlip, []);
        getFlowMock.mockRejectedValue(makeAxiosError(403));
        await reload();
        expect(await screen.findByText('Failed to load flow.')).toBeInTheDocument();
        expect(screen.queryByTestId('react-flow')).not.toBeInTheDocument();
      });

      it('can be saved once svc gives the flow again', async () => {
        updateFlowMutateAsync.mockResolvedValue({ draftVersionId: 'v-saved' });
        await refused(403);
        getFlowMock.mockResolvedValue(flowWithNode);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(screen.queryByText(REFUSED)).not.toBeInTheDocument());
        expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
        fireEvent.click(screen.getByTestId('save-button'));
        await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalledTimes(1));
      });

      it("asks before somebody else's version takes their place", async () => {
        await refused(403);
        getFlowMock.mockResolvedValue(version('v-theirs', []));
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByText('This flow changed while you were editing')).toBeInTheDocument();
        expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
      });
    });

    it('can be asked for again when it could not be loaded at all', async () => {
      setPermissions(['FLOW_EDIT']);
      getFlowMock.mockRejectedValue(makeAxiosError(500));
      render(wrap(<FlowsCanvasPage />));
      await screen.findByText('Failed to load flow.');
      getFlowMock.mockResolvedValue(flowWithNode);
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByTestId('react-flow')).toBeInTheDocument();
    });
  });

  // ------------------------------------------------------------------
  // Flow GET 404 — deleted flow, stale bookmark, or a link to another org's
  // flow (svc scopes every read by :orgId, so a foreign id is simply not
  // found). The QA sweep hit this and got no readable state at all.
  // ------------------------------------------------------------------
  describe('flow not found', () => {
    beforeEach(() => {
      setPermissions(['FLOW_EDIT']);
    });

    it('renders a not-found state with a way back, not a loading or failure state', async () => {
      (getFlow as ReturnType<typeof vi.fn>).mockRejectedValue(makeAxiosError(404, { message: 'Not found' }));

      render(wrap(<FlowsCanvasPage />));

      expect(await screen.findByText("This flow isn't available")).toBeInTheDocument();
      expect(
        screen.getByText(/deleted, or the link points to a flow in a different organization/i),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /back to flows/i })).toBeInTheDocument();
      // The two states it must NOT be stuck in.
      expect(screen.queryByText('Loading flow…')).not.toBeInTheDocument();
      expect(screen.queryByText('Failed to load flow.')).not.toBeInTheDocument();
      expect(screen.queryByTestId('react-flow')).not.toBeInTheDocument();
    });

    it('keeps the generic failure copy for a non-404 error', async () => {
      (getFlow as ReturnType<typeof vi.fn>).mockRejectedValue(makeAxiosError(500));

      render(wrap(<FlowsCanvasPage />));

      expect(await screen.findByText('Failed to load flow.')).toBeInTheDocument();
      expect(screen.queryByText("This flow isn't available")).not.toBeInTheDocument();
    });
  });

  describe('dialog delete-key guard', () => {
    beforeEach(() => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
    });

    it('disables ReactFlow deleteKeyCode and blocks onBeforeDelete while a dialog is open', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();
      expect(lastReactFlowProps['deleteKeyCode']).toEqual(['Backspace', 'Delete']);

      // Open SettingsDrawer (real UI Dialog)
      fireEvent.click(screen.getByTestId('settings-drawer-trigger'));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      await waitFor(() => expect(lastReactFlowProps['deleteKeyCode']).toBeNull());

      // Pressing Backspace and Delete inside the dialog must not remove the step.
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Backspace' });
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Delete' });
      const beforeDelete = lastReactFlowProps['onBeforeDelete'] as (d: { nodes: unknown[]; edges: unknown[] }) => Promise<unknown>;
      expect(await beforeDelete({ nodes: [{ id: 'n1' }], edges: [] })).toBe(false);
      expect(screen.getByTestId('mock-node-n1')).toBeInTheDocument();

      // Closing the dialog restores deleteKeyCode.
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(lastReactFlowProps['deleteKeyCode']).toEqual(['Backspace', 'Delete']));
    });

    it('disables ReactFlow deleteKeyCode while ComponentAssistPopover is open', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();
      expect(lastReactFlowProps['deleteKeyCode']).toEqual(['Backspace', 'Delete']);

      act(() => {
        useComponentAssistStore.getState().open('n1');
      });
      await waitFor(() => expect(lastReactFlowProps['deleteKeyCode']).toBeNull());

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Backspace' });
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Delete' });
      expect(screen.getByTestId('mock-node-n1')).toBeInTheDocument();

      act(() => {
        useComponentAssistStore.getState().close();
      });
      await waitFor(() => expect(lastReactFlowProps['deleteKeyCode']).toEqual(['Backspace', 'Delete']));
    });
  });

  describe('canvas undo/redo and delete toast', () => {
    beforeEach(() => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
      updateFlowMutateAsync.mockResolvedValue({ draftVersionId: 'v-saved' });
    });

    it('supports Undo/Redo via toolbar buttons and keyboard shortcuts and preserves history across save', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-undo-button')).toBeDisabled();

      // Add a new component via palette.
      act(() => {
        lastPaletteProps?.onAddComponent?.('core.http');
      });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));
      expect(screen.getByTestId('canvas-undo-button')).toBeEnabled();

      // Saving must not clear undo/redo history.
      fireEvent.click(screen.getByTestId('save-button'));
      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalledTimes(1));
      expect(screen.getByTestId('canvas-undo-button')).toBeEnabled();

      // Focus inside an input ignores Cmd/Ctrl+Z so native text undo works.
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();
      fireEvent.keyDown(input, { key: 'z', metaKey: true });
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);
      input.remove();

      // Undo via Meta+Z removes the added node.
      fireEvent.keyDown(document, { key: 'z', metaKey: true });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(1));
      expect(screen.getByTestId('canvas-redo-button')).toBeEnabled();

      // Redo via Meta+Shift+Z restores the added node.
      fireEvent.keyDown(document, { key: 'z', metaKey: true, shiftKey: true });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));

      // Toolbar Undo button works too.
      fireEvent.click(screen.getByTestId('canvas-undo-button'));
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(1));

      // Dialog open blocks canvas Undo shortcut.
      fireEvent.click(screen.getByTestId('settings-drawer-trigger'));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'z', metaKey: true, shiftKey: true });
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(1);
    });

    it('shows a Step deleted toast with an Undo action after node deletion', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();

      // Add a second node so we can simulate deleting it cleanly.
      act(() => {
        lastPaletteProps?.onAddComponent?.('core.http');
      });
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2));

      const beforeDelete = lastReactFlowProps['onBeforeDelete'] as (d: { nodes: { id: string }[]; edges: unknown[] }) => Promise<unknown>;
      const onNodesDelete = lastReactFlowProps['onNodesDelete'] as (deleted: { id: string }[]) => void;

      await act(async () => {
        expect(await beforeDelete({ nodes: [{ id: 'n1' }], edges: [{ id: 'e1' }] })).toBe(true);
        // What xyflow does then: first the edges, right after that the steps.
        const removed = (id: string) => ({ toArray: () => [{ type: 'remove', id }] });
        (lastReactFlowProps['onEdgesChange'] as (c: unknown) => void)(removed('e1'));
        onNodesDelete([{ id: 'n1' }]);
        (lastReactFlowProps['onNodesChange'] as (c: unknown) => void)(removed('n1'));
      });

      const alerts = useAlertStore.getState().alerts;
      const deleteToast = alerts.find((a) => a.title === 'Step deleted');
      expect(deleteToast).toBeDefined();
      expect(deleteToast?.action?.label).toBe('Undo');

      // Invoke Undo from the toast action — restores the pre-delete snapshot and dismisses the toast.
      act(() => {
        deleteToast?.action?.onClick();
      });
      expect(useAlertStore.getState().alerts.find((a) => a.title === 'Step deleted')).toBeUndefined();
      expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(2);

      // The delete was one step to undo: the next one is the added step.
      fireEvent.click(screen.getByTestId('canvas-undo-button'));
      await waitFor(() => expect(screen.getAllByTestId(/^mock-node-/)).toHaveLength(1));
    });

    it('dismisses the Step deleted toast on a subsequent edit', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();

      const onNodesDelete = lastReactFlowProps['onNodesDelete'] as (deleted: { id: string }[]) => void;
      const onNodesChange = lastReactFlowProps['onNodesChange'] as (c: unknown) => void;

      await act(async () => {
        onNodesDelete([{ id: 'n1' }]);
        onNodesChange({ toArray: () => [{ type: 'remove', id: 'n1' }] });
      });
      expect(useAlertStore.getState().alerts.find((a) => a.dedupeKey === 'canvas-step-deleted')).toBeDefined();

      // After the microtask clears the paired-remove guard, another edit dismisses the toast.
      await act(async () => {
        await Promise.resolve();
      });
      act(() => {
        lastPaletteProps?.onAddComponent?.('core.http');
      });
      expect(useAlertStore.getState().alerts.find((a) => a.dedupeKey === 'canvas-step-deleted')).toBeUndefined();
    });

    it('records a move with the arrow keys, and a drag only once', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-undo-button')).toBeDisabled();

      const onNodesChange = lastReactFlowProps['onNodesChange'] as (c: unknown) => void;
      const onNodeDragStart = lastReactFlowProps['onNodeDragStart'] as () => void;
      const onNodeDragStop = lastReactFlowProps['onNodeDragStop'] as () => void;
      // What xyflow sends at the end of a drag comes before onNodeDragStop, which records it.
      act(() => {
        onNodeDragStart();
        onNodesChange({ toArray: () => [{ type: 'position', id: 'n1', position: { x: 10, y: 20 }, dragging: true }] });
        onNodesChange({ toArray: () => [{ type: 'position', id: 'n1', position: { x: 10, y: 20 }, dragging: false }] });
      });
      expect(screen.getByTestId('canvas-undo-button')).toBeDisabled();
      act(() => onNodeDragStop());

      act(() => {
        onNodesChange({ toArray: () => [{ type: 'position', id: 'n1', position: { x: 15, y: 20 }, dragging: false }] });
      });
      await waitFor(() => expect(screen.getByTestId('canvas-undo-button')).toBeEnabled());
    });

    it('does not undo to before a graph that came from somebody else or from the assistant', async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const tidyUpAndSave = async () => {
        fireEvent.click(screen.getByTestId('canvas-tidy-up-button'));
        await waitFor(() => expect(screen.getByTestId('canvas-undo-button')).toBeEnabled());
        updateFlowMutateAsync.mockClear();
        fireEvent.click(screen.getByTestId('save-button'));
        await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalledTimes(1));
        await act(async () => {}); // the answer of svc: nothing is unsaved now
        expect(screen.getByTestId('canvas-undo-button')).toBeEnabled();
      };
      // With its panel open, the canvas does not take over what the assistant did.
      const [step] = flowWithNode.draftVersion.data.nodes;
      const data = { ...flowWithNode.draftVersion.data, nodes: [{ ...step!, selected: false }] };
      vi.mocked(getFlow).mockResolvedValue({ ...flowWithNode, draftVersion: { ...flowWithNode.draftVersion, data } } as never);
      render(wrap(<FlowsCanvasPage />, qc));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();

      await tidyUpAndSave();
      const byAssistant = { nodes: [{ id: 'n-ai', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'test.comp' } }], edges: [] };
      act(() => useAssistantStore.getState().setLatestFlowSnapshot(byAssistant as never));
      expect(await screen.findByTestId('mock-node-n-ai')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-undo-button')).toBeDisabled();

      await tidyUpAndSave();
      const [key, orgId, id] = qc.getQueryCache().find({ queryKey: ['flow'], exact: false })!.queryKey as string[];
      const theirs = { nodes: [{ ...byAssistant.nodes[0]!, id: 'n-theirs' }], edges: [] };
      act(() => { qc.setQueryData([key, orgId, id], { ...flowWithNode, draftVersion: { ...flowWithNode.draftVersion, flowVersionId: 'v-theirs', data: theirs } }); });
      expect(await screen.findByTestId('mock-node-n-theirs')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-undo-button')).toBeDisabled();
    });
  });

  describe('canvas layout and zoom bounds', () => {
    beforeEach(() => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...flowWithNode,
        draftVersion: {
          ...flowWithNode.draftVersion,
          data: {
            ...flowWithNode.draftVersion.data,
            nodes: [
              { ...flowWithNode.draftVersion.data.nodes[0]!, id: 'n1', position: { x: 17, y: 23 } },
              { ...flowWithNode.draftVersion.data.nodes[0]!, id: 'n2', position: { x: 19, y: 29 } },
            ],
          },
        },
      });
    });

    it('configures lower minZoom, toolbar-padded fitViewOptions, and undoable Tidy up', async () => {
      render(wrap(<FlowsCanvasPage />));
      expect(await screen.findByTestId('mock-node-n1')).toBeInTheDocument();

      expect(lastReactFlowProps['minZoom']).toBe(0.15);
      expect(lastReactFlowProps['fitViewOptions']).toEqual({
        padding: { top: '96px', right: '24px', bottom: '56px', left: '56px' },
      });

      const beforeNodes = (lastReactFlowProps['nodes'] as Array<{ id: string; position: { x: number; y: number } }>).map((n) => ({
        id: n.id,
        position: n.position,
      }));
      expect(beforeNodes).toEqual([
        { id: 'n1', position: { x: 17, y: 23 } },
        { id: 'n2', position: { x: 19, y: 29 } },
      ]);

      fireEvent.click(screen.getByTestId('canvas-tidy-up-button'));
      await waitFor(() => {
        const after = (lastReactFlowProps['nodes'] as Array<{ id: string; position: { x: number; y: number } }>).map((n) => n.position);
        expect(after).not.toEqual(beforeNodes.map((n) => n.position));
      });

      // Undo restores the exact positions from before Tidy up.
      fireEvent.click(screen.getByTestId('canvas-undo-button'));
      await waitFor(() => {
        const restored = (lastReactFlowProps['nodes'] as Array<{ id: string; position: { x: number; y: number } }>).map((n) => ({
          id: n.id,
          position: n.position,
        }));
        expect(restored).toEqual(beforeNodes);
      });
    });
  });

  describe('phone read-only view', () => {
    it('shows the read-only phone notice and hides editing chrome below 768px', async () => {
      const origMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query === '(max-width: 767px)',
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      try {
        setPermissions(['FLOW_READ', 'FLOW_EDIT', 'FLOW_EXECUTE', 'FLOW_PUBLISH']);
        (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
        render(wrap(<FlowsCanvasPage />));

        expect(await screen.findByTestId('phone-readonly-notice')).toBeInTheDocument();
        expect(screen.getByText('Viewing flow in read-only mode')).toBeInTheDocument();
        expect(screen.queryByTestId('pill-container')).not.toBeInTheDocument();
        expect(lastReactFlowProps['nodesDraggable']).toBe(false);
        expect(lastReactFlowProps['nodesConnectable']).toBe(false);
      } finally {
        window.matchMedia = origMatchMedia;
      }
    });

    it('keeps edit mode active below 768px when there are unsaved changes', async () => {
      const origMatchMedia = window.matchMedia;
      let isNarrow = false;
      const listeners = new Set<() => void>();
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        get matches() {
          return query === '(max-width: 767px)' ? isNarrow : false;
        },
        media: query,
        onchange: null,
        addEventListener: vi.fn((_ev: string, cb: () => void) => {
          listeners.add(cb);
        }),
        removeEventListener: vi.fn((_ev: string, cb: () => void) => {
          listeners.delete(cb);
        }),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      try {
        setPermissions(['FLOW_READ', 'FLOW_EDIT', 'FLOW_EXECUTE', 'FLOW_PUBLISH']);
        (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithNode);
        render(wrap(<FlowsCanvasPage />));

        expect(await screen.findByTestId('pill-container')).toBeInTheDocument();
        expect(screen.queryByTestId('phone-readonly-notice')).not.toBeInTheDocument();

        // Mark canvas dirty via node input change
        fireEvent.click(await screen.findByTestId('canvas-tidy-up-button'));
        expect(await screen.findByTestId('save-button')).toBeInTheDocument();

        // Shrink viewport below 768px while dirty — must remain editable
        act(() => {
          isNarrow = true;
          listeners.forEach((cb) => cb());
        });

        expect(screen.queryByTestId('phone-readonly-notice')).not.toBeInTheDocument();
        expect(screen.getByTestId('pill-container')).toBeInTheDocument();
        expect(screen.getByTestId('save-button')).toBeInTheDocument();
        expect(lastReactFlowProps['nodesDraggable']).toBe(true);
      } finally {
        window.matchMedia = origMatchMedia;
      }
    });
  });
});
