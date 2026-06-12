/**
 * H49 / web-06-F1 — envelope unwrapping bug in useDeletedFlows.
 *
 * svc returns { items: DeletedFlowRowDTO[], total, limit, offset }.
 * The original hook returned r.data (the full envelope object).
 * The DeletedFlowsPage guards on rows?.length which is undefined on the
 * envelope → table never renders.
 *
 * Fix: return r.data.items and type the response as the envelope.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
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
import { useDeletedFlows, type DeletedFlowRow } from '../useDeletedFlows';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

/** Exact shape svc returns from GET /admin/organizations/:orgId/flows/deleted */
const REAL_SVC_ENVELOPE = {
  items: [
    {
      flowId: 'f1f1f1f1-0000-0000-0000-000000000001',
      name: 'My Test Flow',
      deletedAt: '2026-01-01T00:00:00.000Z',
      deletedByUserId: null,
    },
  ],
  total: 1,
  limit: 25,
  offset: 0,
};

describe('useDeletedFlows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the items array (not the envelope object) when svc responds with {items,total,limit,offset}', async () => {
    // Before the fix: r.data was the envelope → data was the object, not an array.
    // After the fix: r.data.items is returned → data is the items array.
    vi.mocked(client.get).mockResolvedValueOnce({ data: REAL_SVC_ENVELOPE });

    const { result } = renderHook(() => useDeletedFlows('org-uuid-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Must be an array, not the envelope object.
    expect(Array.isArray(result.current.data)).toBe(true);
    const rows = result.current.data as DeletedFlowRow[];
    expect(rows).toHaveLength(1);
    const first = rows[0];
    expect(first).toBeDefined();
    expect(first?.flowId).toBe('f1f1f1f1-0000-0000-0000-000000000001');
    expect(first?.name).toBe('My Test Flow');
    expect(first?.deletedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(first?.deletedByUserId).toBeNull();
  });

  it('returns an empty array when svc returns {items:[],total:0}', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      data: { items: [], total: 0, limit: 25, offset: 0 },
    });

    const { result } = renderHook(() => useDeletedFlows('org-uuid-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(Array.isArray(result.current.data)).toBe(true);
    expect(result.current.data).toHaveLength(0);
  });

  it('is disabled (idle) when orgId is null', () => {
    const { result } = renderHook(() => useDeletedFlows(null), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('calls the correct URL', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: REAL_SVC_ENVELOPE });

    renderHook(() => useDeletedFlows('my-org-id'), { wrapper });

    await waitFor(() => expect(vi.mocked(client.get)).toHaveBeenCalled());

    // web-06-F2: hook now sends explicit limit=100/offset=0 so orgs with >25
    // deleted flows are not silently truncated (svc default is 25).
    expect(client.get).toHaveBeenCalledWith(
      '/admin/organizations/my-org-id/flows/deleted',
      { params: { limit: 100, offset: 0 } },
    );
  });
});
