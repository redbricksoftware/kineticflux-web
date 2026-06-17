import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import { useListFlows, flowsQueryKey } from '../useListFlows';

const mockFlows: FlowRowDTO[] = [
  {
    flowId: 'flow-1',
    organizationId: 'org-1',
    name: 'My Flow',
    description: null,
    icon: null,
    gradient: null,
    isActive: true,
    basedOnTemplateId: null,
    createdAt: null,
    updatedAt: null,
    componentIds: [],
    flowFailureContact: null,
  },
];

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useListFlows', () => {
  it('GETs the right URL and unwraps the { items, nextCursor } envelope into a flat array', async () => {
    // svc paginates this endpoint: it returns `{ items, nextCursor }`, not a
    // bare array (see svc flow.controller.ts). The hook must unwrap `.items` so
    // every consumer (Sidebar, LogsPage, RunInspectPage, FlowsListPage) keeps
    // receiving a `FlowRowDTO[]`.
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { items: mockFlows, nextCursor: null },
    });

    const { result } = renderHook(() => useListFlows('org-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/flows');
    expect(result.current.data).toEqual(mockFlows);
  });

  it('uses query key [flows, orgId]', () => {
    expect(flowsQueryKey('org-1')).toEqual(['flows', 'org-1']);
  });

  it('is disabled when orgId is empty', () => {
    const { result } = renderHook(() => useListFlows(''), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });
});
