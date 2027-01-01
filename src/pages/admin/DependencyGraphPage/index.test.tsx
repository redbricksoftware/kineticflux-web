import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { UseMutationResult } from '@tanstack/react-query';
import type { Node, Edge } from '@xyflow/react';
import type { AtlasPageDTO, ReconcileResultDTO } from '@/api/dependency-graph/index';
import { PermissionENUM, NodeTypeENUM, EdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { useDependencyAtlas } from '@/api/dependency-graph/useDependencyAtlas';
import { DependencyGraphPage } from './index';
import * as layoutModule from './layout';

// Track the last ReactFlow props for assertion
let lastReactFlowNodes: Node[] = [];
let lastReactFlowEdges: Edge[] = [];
let lastOnNodeClick: ((e: React.MouseEvent, node: Node) => void) | undefined;

vi.mock('@xyflow/react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    ReactFlow: ({
      children,
      nodes,
      edges,
      onNodeClick,
    }: {
      children?: React.ReactNode;
      nodes: Node[];
      edges: Edge[];
      onNodeClick?: (e: React.MouseEvent, node: Node) => void;
    }) => {
      lastReactFlowNodes = nodes ?? [];
      lastReactFlowEdges = edges ?? [];
      lastOnNodeClick = onNodeClick;
      return React.createElement('div', { 'data-testid': 'react-flow' }, children);
    },
    Background: () => null,
    Controls: () => null,
  };
});

// ── Auth store mock ───────────────────────────────────────────────────────────

type UserPermEntry = { organizationId: string | null; permissions: PermissionENUM[] };
const authState: {
  userPermissions: UserPermEntry[];
  hasPermission: (orgId: string | null, perm: PermissionENUM) => boolean;
} = {
  userPermissions: [],
  hasPermission(orgId, perm) {
    return authState.userPermissions.some(
      (e) =>
        (e.organizationId === null || e.organizationId === orgId) &&
        (e.permissions as string[]).includes(perm as string),
    );
  },
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: typeof authState) => T) => sel(authState),
}));

// ── Alert store mock ─────────────────────────────────────────────────────────

const mockPush = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPush }) => unknown) =>
    sel({ push: mockPush }),
}));

// ── API hook mocks ────────────────────────────────────────────────────────────

type Atlas = ReturnType<typeof useDependencyAtlas>;
const mockUseDependencyAtlas = vi.fn<(orgId: string) => Atlas>();

/** The query with these pages. */
function atlas(pages: AtlasPageDTO[], more: Partial<Atlas> = {}): Atlas {
  return { data: { pages, pageParams: [] }, isError: false, hasNextPage: false, isFetchingNextPage: false, isFetchNextPageError: false, fetchNextPage: vi.fn(), ...more } as unknown as Atlas;
}

vi.mock('@/api/dependency-graph/useDependencyAtlas', () => ({
  useDependencyAtlas: (orgId: string) => mockUseDependencyAtlas(orgId),
}));

const mockReconcileMutate = vi.fn();
const mockReconcileMutation: Partial<UseMutationResult<ReconcileResultDTO, Error, void>> = {
  mutate: mockReconcileMutate,
  isPending: false,
};

vi.mock('@/api/dependency-graph/useReconcileOrg', () => ({
  useReconcileOrg: () => mockReconcileMutation,
}));

// Also mock SidePanel to keep page tests lean
vi.mock('./SidePanel', () => ({
  SidePanel: () => null,
}));

// ── Shared helpers ────────────────────────────────────────────────────────────

const defaultQueryResult = atlas([{ nodes: [], edges: [], nextCursor: null }]);

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/organizations/test-org/admin/dependency-graph']}>
        <Routes>
          <Route
            path="/organizations/:orgId/admin/dependency-graph"
            element={children}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('DependencyGraphPage', () => {
  beforeEach(() => {
    authState.userPermissions = [];
    mockPush.mockClear();
    mockReconcileMutate.mockClear();
  });

  it('does not render a nested main landmark inside the app shell', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('renders the title from i18n', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByText('Dependency Atlas')).toBeInTheDocument();
  });

  it('renders the subtitle from i18n', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(
      screen.getByText('Connector instances, secrets, and the flows that depend on them.'),
    ).toBeInTheDocument();
  });

  it('renders the atlas canvas container', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByTestId('atlas-canvas')).toBeInTheDocument();
  });

  it('renders the ReactFlow stub inside the canvas', () => {
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByTestId('react-flow')).toBeInTheDocument();
  });

  it('renders the error message when useDependencyAtlas returns an error', () => {
    mockUseDependencyAtlas.mockReturnValue(atlas([], { data: undefined, isError: true } as Partial<Atlas>));
    render(<DependencyGraphPage />, { wrapper });
    expect(
      screen.getByText('Failed to load the dependency graph. Try again.'),
    ).toBeInTheDocument();
  });

  it('runs dagre layout — nodes have non-zero positions after layout', () => {
    mockUseDependencyAtlas.mockReturnValue(atlas([
      {
        nodes: [
          { id: 'flow-1', type: NodeTypeENUM.FLOW, name: 'Flow One' },
          { id: 'ci-1', type: NodeTypeENUM.CONNECTOR_INSTANCE, name: 'My Connector' },
          { id: 'sr-1', type: NodeTypeENUM.SECRET_REF, name: null },
        ],
        edges: [
          { id: 'e1', source: 'flow-1', target: 'ci-1', kind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE },
          { id: 'e2', source: 'flow-1', target: 'sr-1', kind: EdgeKindENUM.FLOW_USES_SECRET_REF },
        ],
        nextCursor: null,
      },
    ]));
    render(<DependencyGraphPage />, { wrapper });

    // 3 nodes, 2 edges passed to ReactFlow
    expect(lastReactFlowNodes).toHaveLength(3);
    expect(lastReactFlowEdges).toHaveLength(2);

    // dagre must have assigned non-zero positions to each node
    for (const node of lastReactFlowNodes) {
      const { x, y } = node.position;
      expect(x !== 0 || y !== 0).toBe(true);
    }
  });

  it('applies dashed style to FLOW_USES_SECRET_REF edges and solid to FLOW_USES_CONNECTOR_INSTANCE', () => {
    mockUseDependencyAtlas.mockReturnValue(atlas([
      {
        nodes: [
          { id: 'flow-1', type: NodeTypeENUM.FLOW, name: 'Flow One' },
          { id: 'ci-1', type: NodeTypeENUM.CONNECTOR_INSTANCE, name: 'My Connector' },
          { id: 'sr-1', type: NodeTypeENUM.SECRET_REF, name: null },
        ],
        edges: [
          { id: 'e1', source: 'flow-1', target: 'ci-1', kind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE },
          { id: 'e2', source: 'flow-1', target: 'sr-1', kind: EdgeKindENUM.FLOW_USES_SECRET_REF },
        ],
        nextCursor: null,
      },
    ]));
    render(<DependencyGraphPage />, { wrapper });

    const e1 = lastReactFlowEdges.find((e) => e.id === 'e1');
    const e2 = lastReactFlowEdges.find((e) => e.id === 'e2');
    expect(e1).toBeDefined();
    expect(e2).toBeDefined();
    // solid edge: no strokeDasharray
    expect(e1?.style?.strokeDasharray).toBeUndefined();
    // dashed edge: strokeDasharray set
    expect(e2?.style?.strokeDasharray).toBe('4 4');
  });

  it('maps node types to the correct xyflow type strings', () => {
    mockUseDependencyAtlas.mockReturnValue(atlas([
      {
        nodes: [
          { id: 'flow-1', type: NodeTypeENUM.FLOW, name: 'Flow One' },
          { id: 'ci-1', type: NodeTypeENUM.CONNECTOR_INSTANCE, name: null },
          { id: 'sr-1', type: NodeTypeENUM.SECRET_REF, name: 'My Secret' },
        ],
        edges: [],
        nextCursor: null,
      },
    ]));
    render(<DependencyGraphPage />, { wrapper });

    const flowNode = lastReactFlowNodes.find((n) => n.id === 'flow-1');
    const ciNode = lastReactFlowNodes.find((n) => n.id === 'ci-1');
    const srNode = lastReactFlowNodes.find((n) => n.id === 'sr-1');
    expect(flowNode?.type).toBe('flowNode');
    expect(ciNode?.type).toBe('connectorInstanceNode');
    expect(srNode?.type).toBe('secretRefNode');
  });

  // ── Reconcile button permission gating ──────────────────────────────────────

  it('does NOT render the reconcile button when user lacks ORG_DEPENDENCY_GRAPH_ADMIN', () => {
    authState.userPermissions = [
      {
        organizationId: 'test-org',
        permissions: [PermissionENUM.ORG_DEPENDENCY_GRAPH_READ],
      },
    ];
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });

    expect(screen.queryByTestId('reconcile-button')).not.toBeInTheDocument();
  });

  it('renders the reconcile button when user has ORG_DEPENDENCY_GRAPH_ADMIN', () => {
    authState.userPermissions = [
      {
        organizationId: 'test-org',
        permissions: [PermissionENUM.ORG_DEPENDENCY_GRAPH_ADMIN],
      },
    ];
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });

    expect(screen.getByTestId('reconcile-button')).toBeInTheDocument();
    expect(screen.getByText('Reconcile now')).toBeInTheDocument();
  });

  it('disables the reconcile button while mutation is pending', () => {
    authState.userPermissions = [
      {
        organizationId: 'test-org',
        permissions: [PermissionENUM.ORG_DEPENDENCY_GRAPH_ADMIN],
      },
    ];
    // Override isPending for this test
    (mockReconcileMutation as Partial<UseMutationResult<ReconcileResultDTO, Error, void>>).isPending = true;
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });

    const btn = screen.getByTestId('reconcile-button');
    expect(btn).toBeDisabled();
    expect(screen.getByText('Reconciling…')).toBeInTheDocument();

    // Restore
    (mockReconcileMutation as Partial<UseMutationResult<ReconcileResultDTO, Error, void>>).isPending = false;
  });

  it('platform admin (orgId=null) can also see the reconcile button', () => {
    authState.userPermissions = [
      {
        organizationId: null,
        permissions: [PermissionENUM.ORG_DEPENDENCY_GRAPH_ADMIN],
      },
    ];
    mockUseDependencyAtlas.mockReturnValue(defaultQueryResult);
    render(<DependencyGraphPage />, { wrapper });

    expect(screen.getByTestId('reconcile-button')).toBeInTheDocument();
  });

  const PAGE: AtlasPageDTO = {
    nodes: [
      { id: 'flow-1', type: NodeTypeENUM.FLOW, name: 'Flow One' },
      { id: 'ci-1', type: NodeTypeENUM.CONNECTOR_INSTANCE, name: 'My Connector' },
      { id: 'sr-1', type: NodeTypeENUM.SECRET_REF, name: null },
    ],
    edges: [
      { id: 'e1', source: 'flow-1', target: 'ci-1', kind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE },
      { id: 'e2', source: 'flow-1', target: 'sr-1', kind: EdgeKindENUM.FLOW_USES_SECRET_REF },
    ],
    nextCursor: null,
  };
  const nodeIds = () => lastReactFlowNodes.map((n) => n.id).sort();
  const edgeIds = () => lastReactFlowEdges.map((e) => e.id).sort();

  it('hides the types that are not ticked, with their lines (web-032-04, web-063-15)', () => {
    mockUseDependencyAtlas.mockReturnValue(atlas([PAGE]));
    render(<DependencyGraphPage />, { wrapper });
    const [flows, connections, secrets] = screen.getAllByRole('checkbox') as [HTMLElement, HTMLElement, HTMLElement];

    fireEvent.click(connections);
    expect(nodeIds()).toEqual(['flow-1', 'sr-1']);
    expect(edgeIds()).toEqual(['e2']);

    fireEvent.click(connections);
    fireEvent.click(flows);
    expect(nodeIds()).toEqual(['ci-1', 'sr-1']);
    expect(edgeIds()).toEqual([]);

    fireEvent.click(connections);
    fireEvent.click(secrets);
    expect(nodeIds()).toEqual([]);
    expect(screen.getByText('Choose at least one type to see the graph.')).toBeInTheDocument();
  });

  it('says when flows are missing and loads more, with a connection of both pages once (web-032-03, web-063-14)', () => {
    const fetchNextPage = vi.fn();
    mockUseDependencyAtlas.mockReturnValue(atlas([PAGE], { hasNextPage: true, fetchNextPage }));
    const { rerender } = render(<DependencyGraphPage />, { wrapper });
    expect(screen.getByRole('status')).toHaveTextContent(/only some of the flows are shown/i);
    fireEvent.click(screen.getByRole('button', { name: 'Load more flows' }));
    expect(fetchNextPage).toHaveBeenCalled();

    const second: AtlasPageDTO = {
      nodes: [{ id: 'flow-2', type: NodeTypeENUM.FLOW, name: 'Flow Two' }, PAGE.nodes[1]!],
      edges: [{ id: 'e3', source: 'flow-2', target: 'ci-1', kind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE }],
      nextCursor: null,
    };
    mockUseDependencyAtlas.mockReturnValue(atlas([PAGE, second]));
    rerender(<DependencyGraphPage />);
    expect(nodeIds()).toEqual(['ci-1', 'flow-1', 'flow-2', 'sr-1']);
    expect(edgeIds()).toEqual(['e1', 'e2', 'e3']);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not re-run layoutGraph when selecting a node', () => {
    const spy = vi.spyOn(layoutModule, 'layoutGraph');
    mockUseDependencyAtlas.mockReturnValue(atlas([PAGE]));
    render(<DependencyGraphPage />, { wrapper });
    expect(spy).toHaveBeenCalledTimes(1);

    const flowNode = lastReactFlowNodes.find((n) => n.id === 'flow-1')!;
    expect(flowNode.selected).toBe(false);
    act(() => {
      lastOnNodeClick?.({} as React.MouseEvent, flowNode);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(lastReactFlowNodes.find((n) => n.id === 'flow-1')?.selected).toBe(true);
    expect(lastReactFlowNodes.find((n) => n.id === 'ci-1')?.selected).toBe(false);
    spy.mockRestore();
  });
});
