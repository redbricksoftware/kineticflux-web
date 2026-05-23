import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { EdgeKindENUM } from '@kineticflux/shared-dto/dist/shared/enums/edgeKind.enum';
import { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import type { FlowDependencyEdge } from '@/api/dependency-graph/index';
import { DependenciesPane } from './DependenciesPane';

// ── Mock hooks ────────────────────────────────────────────────────────────────

const mockUseOutboundEdges = vi.fn<
  [string, NodeTypeENUM, string],
  UseQueryResult<FlowDependencyEdge[], Error>
>();

vi.mock('@/api/dependency-graph/useOutboundEdges', () => ({
  useOutboundEdges: (...args: [string, NodeTypeENUM, string]) =>
    mockUseOutboundEdges(...args),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeEdge(overrides: Partial<FlowDependencyEdge> = {}): FlowDependencyEdge {
  return {
    flowDependencyEdgeId: 'edge-1',
    organizationId: 'org-abc',
    sourceType: NodeTypeENUM.FLOW,
    sourceId: 'flow-123',
    sourceFlowVersionId: 'ver-1',
    targetType: NodeTypeENUM.CONNECTOR_INSTANCE,
    targetId: 'ci-xyz',
    edgeKind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE,
    sourceVertexId: null,
    sourceLocation: { vertexId: 'v1', inputName: 'connectorInstanceId', componentName: 'slack', componentVersion: 1 },
    computedAt: new Date('2026-01-01'),
    ...overrides,
  } as FlowDependencyEdge;
}

function emptyResult(): UseQueryResult<FlowDependencyEdge[], Error> {
  return {
    data: [],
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
    refetch: vi.fn() as UseQueryResult<FlowDependencyEdge[], Error>['refetch'],
    promise: Promise.resolve([]),
  };
}

function withData(data: FlowDependencyEdge[]): UseQueryResult<FlowDependencyEdge[], Error> {
  return { ...emptyResult(), data, promise: Promise.resolve(data) };
}

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('<DependenciesPane />', () => {
  it('shows empty state when flow has no outbound edges', () => {
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(<DependenciesPane orgId="org-abc" flowId="flow-123" />, { wrapper });

    expect(screen.getByText('Dependencies')).toBeInTheDocument();
    expect(screen.getByText('This flow has no recorded dependencies.')).toBeInTheDocument();
  });

  it('renders connector-instance and secret-ref sections with links when edges exist', () => {
    mockUseOutboundEdges.mockReturnValue(
      withData([
        makeEdge({
          flowDependencyEdgeId: 'edge-ci',
          targetId: 'ci-xyz',
          targetType: NodeTypeENUM.CONNECTOR_INSTANCE,
          edgeKind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE,
        }),
        makeEdge({
          flowDependencyEdgeId: 'edge-sr',
          targetId: 'sr-secret-1',
          targetType: NodeTypeENUM.SECRET_REF,
          edgeKind: EdgeKindENUM.FLOW_USES_SECRET_REF,
        }),
      ]),
    );

    render(<DependenciesPane orgId="org-abc" flowId="flow-123" />, { wrapper });

    // Section headings
    expect(screen.getByText('Connector instances')).toBeInTheDocument();
    expect(screen.getByText('Secrets')).toBeInTheDocument();

    // Connector instance deep-link
    const ciLink = screen.getByRole('link', { name: 'ci-xyz' });
    expect(ciLink).toBeInTheDocument();
    expect(ciLink).toHaveAttribute('href', '/organizations/org-abc/settings/connectors');

    // Secret ref deep-link
    const srLink = screen.getByRole('link', { name: 'sr-secret-1' });
    expect(srLink).toBeInTheDocument();
    expect(srLink).toHaveAttribute('href', '/secrets');
  });
});
