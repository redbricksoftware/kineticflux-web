import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useDependencyAtlas } from '../useDependencyAtlas';
import { useInboundEdges } from '../useInboundEdges';
import { useOutboundEdges } from '../useOutboundEdges';
import { useConnectorInstanceDependents, useSecretRefDependents } from '../useDependents';
import { useReconcileOrg } from '../useReconcileOrg';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useDependencyAtlas', () => {
  it('GETs /organizations/:orgId/dependency-graph/atlas and returns AtlasPageDTO', async () => {
    const mockAtlas = {
      nodes: [{ id: 'node-1', type: 'CONNECTOR_INSTANCE' }],
      edges: [{ id: 'edge-1', source: 'node-1', target: 'node-2', kind: 'USES' }],
      nextCursor: null,
    };
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockAtlas });

    const { result } = renderHook(
      () => useDependencyAtlas('org-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/dependency-graph/atlas',
      expect.objectContaining({ params: expect.objectContaining({ limit: 100 }) }),
    );
    expect(result.current.data?.pages[0]?.nodes).toHaveLength(1);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('is disabled when orgId is empty', () => {
    const { result } = renderHook(
      () => useDependencyAtlas(''),
      { wrapper },
    );

    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });
});

describe('useInboundEdges', () => {
  it('GETs /organizations/:orgId/dependency-graph/inbound with query params', async () => {
    const mockEnvelope = {
      edges: [
        {
          flowDependencyEdgeId: 'edge-1',
          organizationId: 'org-1',
          sourceType: 'FLOW',
          sourceId: 'flow-1',
          sourceFlowVersionId: 'fv-1',
          targetType: 'CONNECTOR_INSTANCE',
          targetId: 'ci-1',
          edgeKind: 'USES',
          sourceVertexId: 'v-1',
          sourceLocation: { vertexId: 'v-1', inputName: 'auth', componentName: 'Http', componentVersion: 1 },
          computedAt: new Date().toISOString(),
        },
      ],
      nodeNames: { 'flow-1': 'My Flow', 'ci-1': 'My Connector' },
    };
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockEnvelope });

    const { result } = renderHook(
      () => useInboundEdges('org-1', 'CONNECTOR_INSTANCE' as never, 'ci-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/dependency-graph/inbound',
      expect.objectContaining({ params: { targetType: 'CONNECTOR_INSTANCE', targetId: 'ci-1' } }),
    );
    expect(result.current.data?.edges).toHaveLength(1);
    expect(result.current.data?.nodeNames?.['flow-1']).toBe('My Flow');
  });

  it('is disabled when targetId is empty', () => {
    const { result } = renderHook(
      () => useInboundEdges('org-1', 'CONNECTOR_INSTANCE' as never, ''),
      { wrapper },
    );

    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });
});

describe('useOutboundEdges', () => {
  it('GETs /organizations/:orgId/dependency-graph/outbound with query params', async () => {
    const mockEnvelope = {
      edges: [
        {
          flowDependencyEdgeId: 'edge-2',
          organizationId: 'org-1',
          sourceType: 'FLOW',
          sourceId: 'flow-1',
          sourceFlowVersionId: 'fv-1',
          targetType: 'SECRET_REF',
          targetId: 'sr-1',
          edgeKind: 'USES',
          sourceVertexId: 'v-2',
          sourceLocation: { vertexId: 'v-2', inputName: 'token', componentName: 'Slack', componentVersion: 1 },
          computedAt: new Date().toISOString(),
        },
      ],
      nodeNames: { 'flow-1': 'My Flow', 'sr-1': 'My Secret' },
    };
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockEnvelope });

    const { result } = renderHook(
      () => useOutboundEdges('org-1', 'FLOW' as never, 'flow-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/dependency-graph/outbound',
      expect.objectContaining({ params: { sourceType: 'FLOW', sourceId: 'flow-1' } }),
    );
    expect(result.current.data?.edges).toHaveLength(1);
    expect(result.current.data?.edges?.[0]!.targetType).toBe('SECRET_REF');
    expect(result.current.data?.nodeNames?.['sr-1']).toBe('My Secret');
  });
});

describe('useConnectorInstanceDependents', () => {
  it('GETs /organizations/:orgId/connectors/:id/dependents', async () => {
    const mockDependents = [
      { flowId: 'flow-1', vertexId: 'v-1', componentName: 'HttpRequest', inputName: 'auth' },
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockDependents });

    const { result } = renderHook(
      () => useConnectorInstanceDependents('org-1', 'ci-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/connectors/ci-1/dependents',
    );
    expect(result.current.data).toHaveLength(1);
    expect(result.current.data?.[0]!.flowId).toBe('flow-1');
  });

  it('is disabled when id is empty', () => {
    const { result } = renderHook(
      () => useConnectorInstanceDependents('org-1', ''),
      { wrapper },
    );

    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });
});

describe('useSecretRefDependents', () => {
  it('GETs /organizations/:orgId/secret-refs/:id/dependents', async () => {
    const mockDependents = [
      { flowId: 'flow-2', vertexId: 'v-3', componentName: 'Slack', inputName: 'token' },
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockDependents });

    const { result } = renderHook(
      () => useSecretRefDependents('org-1', 'sr-1'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org-1/secret-refs/sr-1/dependents',
    );
    expect(result.current.data).toHaveLength(1);
    expect(result.current.data?.[0]!.componentName).toBe('Slack');
  });
});

describe('useReconcileOrg', () => {
  it('POSTs /organizations/:orgId/dependency-graph/reconcile and invalidates dependency-graph queries', async () => {
    const mockResult = { flowsScanned: 5, edgesAdded: 3, edgesRemoved: 1, driftDetected: true };
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockResult });

    const { result } = renderHook(
      () => useReconcileOrg('org-1'),
      { wrapper },
    );

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith(
      '/organizations/org-1/dependency-graph/reconcile',
    );
    expect(result.current.data?.flowsScanned).toBe(5);
    expect(result.current.data?.driftDetected).toBe(true);
  });
});
