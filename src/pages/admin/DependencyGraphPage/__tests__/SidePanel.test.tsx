import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import type { FlowDependencyEdge } from '@/api/dependency-graph/index';
import { SidePanel } from '../SidePanel';

// ── Mock hooks ────────────────────────────────────────────────────────────────

const mockUseInboundEdges = vi.fn<[string, NodeTypeENUM, string], UseQueryResult<FlowDependencyEdge[], Error>>();
const mockUseOutboundEdges = vi.fn<[string, NodeTypeENUM, string], UseQueryResult<FlowDependencyEdge[], Error>>();

vi.mock('@/api/dependency-graph/useInboundEdges', () => ({
  useInboundEdges: (...args: [string, NodeTypeENUM, string]) => mockUseInboundEdges(...args),
}));

vi.mock('@/api/dependency-graph/useOutboundEdges', () => ({
  useOutboundEdges: (...args: [string, NodeTypeENUM, string]) => mockUseOutboundEdges(...args),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeEdge(overrides: Partial<FlowDependencyEdge> = {}): FlowDependencyEdge {
  return {
    flowDependencyEdgeId: 'edge-1',
    organizationId: 'test-org',
    sourceType: NodeTypeENUM.FLOW,
    sourceId: 'flow-abc',
    sourceFlowVersionId: 'v1',
    targetType: NodeTypeENUM.CONNECTOR_INSTANCE,
    targetId: 'ci-xyz',
    kind: 'FLOW_USES_CONNECTOR_INSTANCE' as FlowDependencyEdge['kind'],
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

describe('<SidePanel />', () => {
  it('shows empty state when selected is null', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(<SidePanel orgId="test-org" selected={null} />, { wrapper });

    expect(screen.getByTestId('side-panel-empty')).toBeInTheDocument();
    expect(
      screen.getByText('No dependencies recorded for this node yet.'),
    ).toBeInTheDocument();
  });

  it('shows empty lists when selected node has no edges', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'flow-1', type: NodeTypeENUM.FLOW }}
      />,
      { wrapper },
    );

    expect(screen.getByTestId('side-panel')).toBeInTheDocument();
    expect(screen.getByText('flow-1')).toBeInTheDocument();
    // Both sections show the empty label
    expect(screen.getAllByText('No dependencies recorded for this node yet.')).toHaveLength(2);
  });

  it('renders inbound edge rows with links when inbound edges exist', () => {
    mockUseInboundEdges.mockReturnValue(
      withData([makeEdge({ sourceId: 'flow-abc', sourceType: NodeTypeENUM.FLOW })]),
    );
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'ci-xyz', type: NodeTypeENUM.CONNECTOR_INSTANCE }}
      />,
      { wrapper },
    );

    const link = screen.getByRole('link', { name: 'flow-abc' });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/flows/flow-abc');
  });

  it('renders outbound edge rows with links when outbound edges exist', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(
      withData([
        makeEdge({
          flowDependencyEdgeId: 'edge-out',
          targetId: 'ci-xyz',
          targetType: NodeTypeENUM.CONNECTOR_INSTANCE,
        }),
      ]),
    );

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'flow-1', type: NodeTypeENUM.FLOW }}
      />,
      { wrapper },
    );

    const link = screen.getByRole('link', { name: 'ci-xyz' });
    expect(link).toBeInTheDocument();
    // connector instance links to the settings/connectors page for the org
    expect(link).toHaveAttribute('href', '/organizations/test-org/settings/connectors');
  });

  it('renders inbound section heading', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'sr-1', type: NodeTypeENUM.SECRET_REF }}
      />,
      { wrapper },
    );

    expect(screen.getByText('Inbound dependencies')).toBeInTheDocument();
    expect(screen.getByText('Outbound dependencies')).toBeInTheDocument();
  });
});
