import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { client } from '@/api/client';
import { useCrossOrgDashboard, type CrossOrgDashboard, type DashboardWindow } from '../useCrossOrgDashboard';

/**
 * A stable QueryClient shared across every render/rerender in a single test —
 * NOT re-created per render. keepPreviousData relies on the cache surviving a
 * queryKey change, so a fresh client on each render would defeat what we test.
 */
function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children);
  };
}

function payload(runsTotal: number): CrossOrgDashboard {
  return {
    kpis: { runsTotal, runsFailed: 0, activeOrgs: 0, totalOrgs: 0, runP95Ms: 0 },
    runsOverTime: [],
    topOrgs: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useCrossOrgDashboard', () => {
  it('requests the given window', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: payload(1) });
    renderHook(() => useCrossOrgDashboard('7d'), { wrapper: makeWrapper() });
    await waitFor(() => expect(client.get).toHaveBeenCalled());
    expect(client.get).toHaveBeenCalledWith('/platform/dashboard', { params: { window: '7d' } });
  });

  it('keeps the previous window data while the next window loads (keepPreviousData) — dashboardpag-1-3', async () => {
    const first = payload(111);
    const second = payload(222);

    // First window resolves immediately; second is deferred so we can inspect
    // the interim state (mid-switch) before it settles.
    let resolveSecond!: () => void;
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: first })
      .mockImplementationOnce(
        () => new Promise((res) => { resolveSecond = () => res({ data: second }); }),
      );

    const { result, rerender } = renderHook(({ w }) => useCrossOrgDashboard(w), {
      wrapper: makeWrapper(),
      initialProps: { w: '24h' as DashboardWindow },
    });

    await waitFor(() => expect(result.current.data).toEqual(first));

    // Switch the window — the queryKey changes and a new fetch starts.
    rerender({ w: '7d' });
    await waitFor(() => expect(result.current.isFetching).toBe(true));

    // WITHOUT placeholderData:keepPreviousData this is where the page blanks —
    // data would be undefined and isLoading true. With the fix the prior data
    // stays put; only isFetching flips.
    expect(result.current.data).toEqual(first);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);

    resolveSecond();
    await waitFor(() => expect(result.current.data).toEqual(second));
    expect(result.current.isPlaceholderData).toBe(false);
  });
});
