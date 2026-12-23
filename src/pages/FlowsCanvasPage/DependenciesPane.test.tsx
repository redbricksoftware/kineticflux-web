import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { EdgeKindENUM } from '@kineticflux/shared-dto/enums/edgeKind.enum';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import type { EdgesWithNamesDTO, FlowDependencyEdge } from '@/api/dependency-graph/index';
import { DependenciesPane } from './DependenciesPane';

// ── Mock hooks ────────────────────────────────────────────────────────────────

const mockUseOutboundEdges = vi.fn<
  (orgId: string, sourceType: NodeTypeENUM | undefined, sourceId: string | undefined) => UseQueryResult<EdgesWithNamesDTO, Error>
>();

vi.mock('@/api/dependency-graph/useOutboundEdges', () => ({
  useOutboundEdges: (...args: [string, NodeTypeENUM | undefined, string | undefined]) =>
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
    refetch: vi.fn() as UseQueryResult<EdgesWithNamesDTO, Error>['refetch'],
    promise: Promise.resolve(envelope),
  } as unknown as UseQueryResult<EdgesWithNamesDTO, Error>;
}

function withData(
  edges: FlowDependencyEdge[],
  nodeNames: Record<string, string | null> = {},
): UseQueryResult<EdgesWithNamesDTO, Error> {
  const envelope: EdgesWithNamesDTO = { edges, nodeNames };
  return { ...emptyResult(), data: envelope, promise: Promise.resolve(envelope) } as unknown as UseQueryResult<EdgesWithNamesDTO, Error>;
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
  it('says that loading failed, and tries again, instead of "no dependencies" (web-040-09)', () => {
    const refetch = vi.fn();
    mockUseOutboundEdges.mockReturnValue({ ...emptyResult(), data: undefined, isError: true, isSuccess: false, error: new Error('x'), status: 'error', refetch } as unknown as UseQueryResult<EdgesWithNamesDTO, Error>);
    render(<MemoryRouter><DependenciesPane orgId="org-abc" flowId="flow-123" /></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('The dependencies could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows empty state when flow has no outbound edges', () => {
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(<DependenciesPane orgId="org-abc" flowId="flow-123" />, { wrapper });

    expect(screen.getByText('Dependencies')).toBeInTheDocument();
    expect(screen.getByText('This flow has no recorded dependencies.')).toBeInTheDocument();
  });

  it('renders connector-instance and secret-ref sections with names when nodeNames present', () => {
    mockUseOutboundEdges.mockReturnValue(
      withData(
        [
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
        ],
        { 'ci-xyz': 'Slack Connector', 'sr-secret-1': 'Slack API Key' },
      ),
    );

    render(<DependenciesPane orgId="org-abc" flowId="flow-123" />, { wrapper });

    // Section headings
    expect(screen.getByText('Connector instances')).toBeInTheDocument();
    expect(screen.getByText('Secrets')).toBeInTheDocument();

    // Connector instance shows resolved name
    const ciLink = screen.getByRole('link', { name: 'Slack Connector' });
    expect(ciLink).toBeInTheDocument();
    expect(ciLink).toHaveAttribute('href', '/organizations/org-abc/settings/connectors');

    // Secret ref shows resolved name
    const srLink = screen.getByRole('link', { name: 'Slack API Key' });
    expect(srLink).toBeInTheDocument();
    expect(srLink).toHaveAttribute('href', '/secrets');
  });

  it('falls back to id when nodeNames is empty', () => {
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

    // Falls back to id (both ≤12 chars → pass through unchanged)
    const ciLink = screen.getByRole('link', { name: 'ci-xyz' });
    expect(ciLink).toBeInTheDocument();
    expect(ciLink).toHaveAttribute('href', '/organizations/org-abc/settings/connectors');

    const srLink = screen.getByRole('link', { name: 'sr-secret-1' });
    expect(srLink).toBeInTheDocument();
    expect(srLink).toHaveAttribute('href', '/secrets');
  });

  it('renders a close button when onClose is provided and calls it on click', () => {
    mockUseOutboundEdges.mockReturnValue(emptyResult());
    const onClose = vi.fn();

    render(<DependenciesPane orgId="org-abc" flowId="flow-123" onClose={onClose} />, { wrapper });

    const closeBtn = screen.getByRole('button', { name: 'Close dependencies panel' });
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders no close button when onClose is omitted', () => {
    mockUseOutboundEdges.mockReturnValue(emptyResult());

    render(<DependenciesPane orgId="org-abc" flowId="flow-123" />, { wrapper });

    expect(
      screen.queryByRole('button', { name: 'Close dependencies panel' }),
    ).not.toBeInTheDocument();
  });
});
