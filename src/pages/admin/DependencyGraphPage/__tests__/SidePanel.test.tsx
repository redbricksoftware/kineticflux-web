import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { EdgeKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { EdgesWithNamesDTO, FlowDependencyEdge } from '@/api/dependency-graph/index';
import { SidePanel } from '../SidePanel';

// ── Mock hooks ────────────────────────────────────────────────────────────────

const mockUseInboundEdges = vi.fn<(id: string, nodeType: NodeTypeENUM | undefined, label: string | undefined) => UseQueryResult<EdgesWithNamesDTO, Error>>();
const mockUseOutboundEdges = vi.fn<(id: string, nodeType: NodeTypeENUM | undefined, label: string | undefined) => UseQueryResult<EdgesWithNamesDTO, Error>>();

vi.mock('@/api/dependency-graph/useInboundEdges', () => ({
  useInboundEdges: (id: string, nodeType: NodeTypeENUM | undefined, label: string | undefined) => mockUseInboundEdges(id, nodeType, label),
}));

vi.mock('@/api/dependency-graph/useOutboundEdges', () => ({
  useOutboundEdges: (id: string, nodeType: NodeTypeENUM | undefined, label: string | undefined) => mockUseOutboundEdges(id, nodeType, label),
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
    edgeKind: EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE,
    sourceVertexId: null,
    sourceLocation: { vertexId: '', inputName: '', componentName: '', componentVersion: 1 },
    computedAt: new Date(0),
    ...overrides,
  } as FlowDependencyEdge;
}

function emptyResult(): UseQueryResult<EdgesWithNamesDTO, Error> {
  const envelope: EdgesWithNamesDTO = { edges: [], nodeNames: {} };
  return {
    data: envelope,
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
    refetch: vi.fn() as UseQueryResult<EdgesWithNamesDTO, Error>['refetch'],
  };
}

function withData(edges: FlowDependencyEdge[], nodeNames: Record<string, string | null> = {}): UseQueryResult<EdgesWithNamesDTO, Error> {
  const envelope: EdgesWithNamesDTO = { edges, nodeNames };
  return {
    data: envelope,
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
    refetch: vi.fn() as UseQueryResult<EdgesWithNamesDTO, Error>['refetch'],
  };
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
      screen.getByText('Select a node to inspect dependencies.'),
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
    // 'flow-1' is ≤12 chars → truncateId passes it through unchanged
    expect(screen.getByText('flow-1')).toBeInTheDocument();
    // Both sections show the empty label
    expect(screen.getAllByText('No dependencies recorded for this node yet.')).toHaveLength(2);
  });

  it('renders inbound edge rows with links using nameOf resolution', () => {
    mockUseInboundEdges.mockReturnValue(
      withData(
        [makeEdge({ sourceId: 'flow-abc', sourceType: NodeTypeENUM.FLOW })],
        { 'flow-abc': 'My Flow' },
      ),
    );
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'ci-xyz', type: NodeTypeENUM.CONNECTOR_INSTANCE }}
      />,
      { wrapper },
    );

    const link = screen.getByRole('link', { name: 'My Flow' });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/flows/flow-abc');
  });

  it('falls back to truncated id when name is null in inbound edges', () => {
    mockUseInboundEdges.mockReturnValue(
      withData(
        [makeEdge({ sourceId: 'flow-abc', sourceType: NodeTypeENUM.FLOW })],
        // No name entry for flow-abc → falls back to id (8 chars, passes through)
        {},
      ),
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

  it('renders outbound edge rows with links using nameOf resolution', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(
      withData(
        [
          makeEdge({
            flowDependencyEdgeId: 'edge-out',
            targetId: 'ci-xyz',
            targetType: NodeTypeENUM.CONNECTOR_INSTANCE,
          }),
        ],
        { 'ci-xyz': 'My Connector' },
      ),
    );

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'flow-1', type: NodeTypeENUM.FLOW }}
      />,
      { wrapper },
    );

    const link = screen.getByRole('link', { name: 'My Connector' });
    expect(link).toBeInTheDocument();
    // connector instance links to the settings/connectors page for the org
    expect(link).toHaveAttribute('href', '/organizations/test-org/settings/connectors');
  });

  it('falls back to truncated id when name is null in outbound edges', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(
      withData(
        [
          makeEdge({
            flowDependencyEdgeId: 'edge-out',
            targetId: 'ci-xyz',
            targetType: NodeTypeENUM.CONNECTOR_INSTANCE,
          }),
        ],
        {},
      ),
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

  it('shows resolved name in header when nodeNames contains the selected id', () => {
    mockUseInboundEdges.mockReturnValue(
      withData([], { 'flow-1': 'My Awesome Flow' }),
    );
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'flow-1', type: NodeTypeENUM.FLOW }}
      />,
      { wrapper },
    );

    expect(screen.getByText('My Awesome Flow')).toBeInTheDocument();
  });

  it('shows selected.name immediately and renders an open link for each node type', () => {
    mockUseInboundEdges.mockReturnValue(emptyResult());
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    const { rerender } = render(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'flow-99', type: NodeTypeENUM.FLOW, name: 'Echo Flow' }}
      />,
      { wrapper },
    );
    expect(screen.getByText('Echo Flow')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open flow' })).toHaveAttribute('href', '/flows/flow-99');

    rerender(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'ci-99', type: NodeTypeENUM.CONNECTOR_INSTANCE, name: 'Public HTTP' }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Open connectors' })).toHaveAttribute(
      'href',
      '/organizations/test-org/settings/connectors',
    );

    rerender(
      <SidePanel
        orgId="test-org"
        selected={{ id: 'sr-99', type: NodeTypeENUM.SECRET_REF, name: 'API Key' }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Open secrets' })).toHaveAttribute('href', '/secrets');
  });
});
