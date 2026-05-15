import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { FlowsCanvasPage } from './FlowsCanvasPage';
import type { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

// ------------------------------------------------------------------
// Mock @xyflow/react — it requires browser APIs (ResizeObserver, etc.)
// not available in jsdom.
// ------------------------------------------------------------------
vi.mock('@xyflow/react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  const MockReactFlow = ({
    children,
    nodes,
    onNodeClick,
    onInit,
  }: {
    children?: React.ReactNode;
    nodes?: { id: string }[];
    onNodeClick?: (e: React.MouseEvent, node: { id: string }) => void;
    onInit?: (instance: { toObject: () => unknown; setViewport: () => void; fitView: () => void; getViewport: () => { x: number; y: number; zoom: number } }) => void;
  }) => {
    React.useEffect(() => {
      onInit?.({
        toObject: () => ({ nodes: nodes ?? [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }),
        setViewport: () => {},
        fitView: () => {},
        getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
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
    }),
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
    useRunEventsContext: () => ({
      runStatus: mockRunStatus,
      vertexStatus: new Map(),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
    }),
    RunEventsContext: {
      Provider: ({ children }: { children: unknown }) =>
        React.createElement(React.Fragment, null, children),
    },
  };
});

// ------------------------------------------------------------------
// Mock Palette to avoid nested API calls; capture props for assertions
// ------------------------------------------------------------------
let lastPaletteProps: { selectedNodes?: ReadonlyArray<{ id: string }>; manifestsById?: ReadonlyMap<string, unknown> } | null = null;
vi.mock('./Palette/Palette', () => ({
  Palette: (props: { selectedNodes?: ReadonlyArray<{ id: string }>; manifestsById?: ReadonlyMap<string, unknown> }) => {
    lastPaletteProps = props;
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
    { type: InputTypeENUM.STRING, name: 'adv_url', displayName: 'Adv URL', advanced: true },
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
    { type: InputTypeENUM.SECRET, name: 'botToken', displayName: 'Authentication', required: true },
    { type: InputTypeENUM.STRING, name: 'channel', displayName: 'Channel' },
  ],
  outputs: [],
};

vi.mock('./Palette/useComponentManifests', () => ({
  useComponentManifests: () => ({ data: [advManifest, authManifest] }),
  useManifest: (id: string) => id === 'test.comp' ? advManifest : undefined,
}));

const updateFlowMutateAsync = vi.fn().mockResolvedValue({});
vi.mock('@/api/flows/useUpdateFlow', () => ({
  useUpdateFlow: () => ({
    mutateAsync: updateFlowMutateAsync,
    isPending: false,
  }),
}));

// ------------------------------------------------------------------
// Mock canvasHelpers
// ------------------------------------------------------------------
vi.mock('./canvasHelpers', () => ({
  buildIsValidConnection: vi.fn(() => () => true),
  buildOnDrop: vi.fn(() => () => {}),
  onDragOver: vi.fn(),
}));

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
  useAuthStore: <T,>(sel: (s: typeof authState) => T) => sel(authState),
  __setPermissions: (perms: string[]) => {
    authState.userPermissions = [
      { organizationId: 'o', permissions: perms as PermissionENUM[] },
    ];
  },
}));
import * as authMock from '@/auth/authStore';
const setPermissions = (perms: string[]) =>
  (authMock as unknown as { __setPermissions: (p: string[]) => void }).__setPermissions(perms);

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
      authProfiles: [
        {
          profileId: 'p1',
          connectorVendor: 'slack',
          name: 'Slack Auth',
          secretRefId: 'sec-1',
          vertexIds: ['n-auth'],
        },
        {
          profileId: 'p2',
          connectorVendor: 'slack',
          name: 'Slack Auth 2',
          secretRefId: 'sec-2',
          vertexIds: [],
        },
      ],
    },
  },
};

const wrap = (ui: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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
    updateFlowMutateAsync.mockResolvedValue({});
  });

  it('shows Save button only when caller has FLOW_EDIT', async () => {
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);

    setPermissions([]);
    const { unmount } = render(wrap(<FlowsCanvasPage />));
    await waitFor(() => expect(getFlow).toHaveBeenCalled());
    expect(screen.queryByTestId('save-button')).toBeNull();
    unmount();

    setPermissions(['FLOW_EDIT']);
    render(wrap(<FlowsCanvasPage />));
    await waitFor(() => expect(screen.getByTestId('save-button')).toBeInTheDocument());
  });

  it('Save button starts disabled, labelled "Saved"', async () => {
    setPermissions(['FLOW_EDIT']);
    (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
    render(wrap(<FlowsCanvasPage />));
    const btn = await screen.findByTestId('save-button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent('Saved');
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
    await screen.findByTestId('save-button');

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
    await screen.findByTestId('save-button');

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

  it('stop button is visible when runStatus is running (requires active run id)', async () => {
    mockRunStatus = 'running';
    setPermissions(['FLOW_EDIT']);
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
    setPermissions(['FLOW_EDIT']);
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
    setPermissions(['FLOW_EDIT']);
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
    await screen.findByTestId('save-button');
    expect(screen.getByTestId('stop-button')).toBeInTheDocument();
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
  // Task B4: Flow info gear button
  // ------------------------------------------------------------------
  describe('Flow info modal', () => {
    it('shows a Flow info gear button for editors and opens the modal with current values', async () => {
      setPermissions(['FLOW_EDIT']);
      const flowWithDesc = {
        ...emptyFlow,
        name: 'My Test Flow',
        description: 'A description',
      };
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithDesc);

      render(wrap(<FlowsCanvasPage />));
      fireEvent.click(await screen.findByRole('button', { name: /flow info/i }));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      expect(screen.getByLabelText(/name/i)).toHaveValue('My Test Flow');
      expect(screen.getByLabelText(/description/i)).toHaveValue('A description');
    });

    it('does not render the Flow info gear button for non-editors', async () => {
      setPermissions([]);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(emptyFlow);
      render(wrap(<FlowsCanvasPage />));
      await waitFor(() => expect(getFlow).toHaveBeenCalled());
      expect(screen.queryByRole('button', { name: /flow info/i })).not.toBeInTheDocument();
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

    it('loads auth profiles and saves authProfiles metadata', async () => {
      setPermissions(['FLOW_EDIT']);
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(flowWithAuthNode);
      render(wrap(<FlowsCanvasPage />));

      expect(await screen.findByText('Authentication')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /split/i }));

      const save = await screen.findByTestId('save-button');
      fireEvent.click(save);

      await waitFor(() => expect(updateFlowMutateAsync).toHaveBeenCalled());
      const arg = updateFlowMutateAsync.mock.calls[0]?.[0] as { data: { authProfiles?: unknown[] } };
      expect(Array.isArray(arg.data.authProfiles)).toBe(true);
      expect((arg.data.authProfiles ?? []).length).toBeGreaterThan(0);
    });

    it('does not allow auth profile mutation from node config in read-only mode', async () => {
      setPermissions(['FLOW_EDIT']);
      const lockedFlowWithAuthNode = {
        ...flowWithAuthNode,
        isLocked: true,
        lockedByUserId: 'other-user',
      };
      (getFlow as ReturnType<typeof vi.fn>).mockResolvedValue(lockedFlowWithAuthNode);

      render(wrap(<FlowsCanvasPage />));

      const authSelect = (await screen.findByLabelText('Authentication')) as HTMLSelectElement;
      expect(authSelect).toBeDisabled();
      const initialProfileId = authSelect.value;

      fireEvent.change(authSelect, { target: { value: 'p2' } });
      expect(authSelect).toHaveValue(initialProfileId);
      expect(screen.queryByTestId('save-button')).toBeNull();
    });
  });
});
