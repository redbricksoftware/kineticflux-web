import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Node, Edge } from '@xyflow/react';
import type { AtlasPageDTO } from '@/api/dependency-graph/index';
import { DependencyGraphPage } from './index';

// Track the last ReactFlow props for assertion
let lastReactFlowNodes: Node[] = [];
let lastReactFlowEdges: Edge[] = [];

vi.mock('@xyflow/react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    ReactFlow: ({ children, nodes, edges }: { children?: React.ReactNode; nodes: Node[]; edges: Edge[] }) => {
      lastReactFlowNodes = nodes ?? [];
      lastReactFlowEdges = edges ?? [];
      return React.createElement('div', { 'data-testid': 'react-flow' }, children);
    },
    Background: () => null,
    Controls: () => null,
  };
});

const mockUseDependencyAtlas = vi.fn<[string], UseQueryResult<AtlasPageDTO, Error>>();

vi.mock('@/api/dependency-graph/useDependencyAtlas', () => ({
  useDependencyAtlas: (...args: [string]) => mockUseDependencyAtlas(...args),
}));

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

describe('DependencyGraphPage', () => {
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
    mockUseDependencyAtlas.mockReturnValue({
      ...defaultQueryResult,
      data: undefined,
      isLoading: false,
      error: new Error('network'),
      isError: true,
      isSuccess: false,
      status: 'error',
    });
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
          { id: 'flow-1', type: 'FLOW' },
          { id: 'ci-1', type: 'CONNECTOR_INSTANCE' },
          { id: 'sr-1', type: 'SECRET_REF' },
        ],
        edges: [
          { id: 'e1', source: 'flow-1', target: 'ci-1', kind: 'FLOW_USES_CONNECTOR_INSTANCE' },
          { id: 'e2', source: 'flow-1', target: 'sr-1', kind: 'FLOW_USES_SECRET_REF' },
        ],
        nextCursor: null,
      },
    });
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
          { id: 'flow-1', type: 'FLOW' },
          { id: 'ci-1', type: 'CONNECTOR_INSTANCE' },
          { id: 'sr-1', type: 'SECRET_REF' },
        ],
        edges: [
          { id: 'e1', source: 'flow-1', target: 'ci-1', kind: 'FLOW_USES_CONNECTOR_INSTANCE' },
          { id: 'e2', source: 'flow-1', target: 'sr-1', kind: 'FLOW_USES_SECRET_REF' },
        ],
        nextCursor: null,
      },
    });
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
          { id: 'flow-1', type: 'FLOW' },
          { id: 'ci-1', type: 'CONNECTOR_INSTANCE' },
          { id: 'sr-1', type: 'SECRET_REF' },
        ],
        edges: [],
        nextCursor: null,
      },
    });
    render(<DependencyGraphPage />, { wrapper });

    const flowNode = lastReactFlowNodes.find((n) => n.id === 'flow-1');
    const ciNode = lastReactFlowNodes.find((n) => n.id === 'ci-1');
    const srNode = lastReactFlowNodes.find((n) => n.id === 'sr-1');
    expect(flowNode?.type).toBe('flowNode');
    expect(ciNode?.type).toBe('connectorInstanceNode');
    expect(srNode?.type).toBe('secretRefNode');
  });
});
