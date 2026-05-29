import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { UseQueryResult, UseMutationResult } from '@tanstack/react-query';
import type { Node, Edge } from '@xyflow/react';
import type { AtlasPageDTO, ReconcileResultDTO } from '@/api/dependency-graph/index';
import { PermissionENUM, NodeTypeENUM, EdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import { DependencyGraphPage } from './index';

// Track the last ReactFlow props for assertion
let lastReactFlowNodes: Node[] = [];
let lastReactFlowEdges: Edge[] = [];

vi.mock('@xyflow/react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    ReactFlow: ({
      children,
      nodes,
      edges,
    }: {
      children?: React.ReactNode;
      nodes: Node[];
      edges: Edge[];
    }) => {
      lastReactFlowNodes = nodes ?? [];
      lastReactFlowEdges = edges ?? [];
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

const mockUseDependencyAtlas = vi.fn<(orgId: string) => UseQueryResult<AtlasPageDTO, Error>>();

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

// Also mock SidePanel and FilterPanel to keep page tests lean
vi.mock('./FilterPanel', () => ({
  FilterPanel: () => null,
}));
vi.mock('./SidePanel', () => ({
  SidePanel: () => null,
}));

// ── Shared helpers ────────────────────────────────────────────────────────────

const defaultQueryResult: UseQueryResult<AtlasPageDTO, Error> = {
  data: { nodes: [], edges: [], nextCursor: null },
  isLoading: false,
  error: null,
  isError: false,
  isPending: false,
  isSuccess: true,
  status: 'success',
  fetchStatus: 'idle',
  isFetching: false,
  isRefetching: false,
  isLoadingError: false,
  isRefetchError: false,
  isStale: false,
  isPlaceholderData: false,
  dataUpdatedAt: 0,
  errorUpdatedAt: 0,
  failureCount: 0,
  failureReason: null,
  errorUpdateCount: 0,
  isFetched: true,
  isFetchedAfterMount: true,
  isInitialLoading: false,
  isPaused: false,
  isEnabled: true,
  refetch: vi.fn() as UseQueryResult<AtlasPageDTO, Error>['refetch'],
  promise: Promise.resolve({ nodes: [], edges: [], nextCursor: null }),
};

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
    const networkErr = new Error('network');
    mockUseDependencyAtlas.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: networkErr,
      isError: true,
      isPending: false,
      isLoadingError: true,
      isRefetchError: false,
      isSuccess: false,
      isPlaceholderData: false,
      status: 'error',
      fetchStatus: 'idle',
      isFetching: false,
      isRefetching: false,
      isStale: false,
      dataUpdatedAt: 0,
      errorUpdatedAt: 0,
      failureCount: 1,
      failureReason: networkErr,
      errorUpdateCount: 1,
      isFetched: true,
      isFetchedAfterMount: true,
      isInitialLoading: false,
      isPaused: false,
      isEnabled: true,
      refetch: vi.fn() as UseQueryResult<AtlasPageDTO, Error>['refetch'],
      promise: Promise.resolve(undefined) as unknown as Promise<AtlasPageDTO>,
    } as UseQueryResult<AtlasPageDTO, Error>);
    render(<DependencyGraphPage />, { wrapper });
    expect(
      screen.getByText('Failed to load the dependency graph. Try again.'),
    ).toBeInTheDocument();
  });

  it('runs dagre layout — nodes have non-zero positions after layout', () => {
    mockUseDependencyAtlas.mockReturnValue({
      ...defaultQueryResult,
      data: {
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
    } as UseQueryResult<AtlasPageDTO, Error>);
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
    mockUseDependencyAtlas.mockReturnValue({
      ...defaultQueryResult,
      data: {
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
    } as UseQueryResult<AtlasPageDTO, Error>);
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
    mockUseDependencyAtlas.mockReturnValue({
      ...defaultQueryResult,
      data: {
        nodes: [
          { id: 'flow-1', type: NodeTypeENUM.FLOW, name: 'Flow One' },
          { id: 'ci-1', type: NodeTypeENUM.CONNECTOR_INSTANCE, name: null },
          { id: 'sr-1', type: NodeTypeENUM.SECRET_REF, name: 'My Secret' },
        ],
        edges: [],
        nextCursor: null,
      },
    } as UseQueryResult<AtlasPageDTO, Error>);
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
});
