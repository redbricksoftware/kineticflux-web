import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useRun } from '../useRun';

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
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useRun', () => {
  it('returns the run on success', async () => {
    const mockRun = { flowRunId: 'run-1', status: 'RUNNING' };
    vi.mocked(client.get).mockResolvedValueOnce({ data: mockRun });

    const { result } = renderHook(() => useRun('org-1', 'run-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/run-1');
    expect(result.current.data).toEqual(mockRun);
  });

  it('is disabled when flowRunId is empty', () => {
    const { result } = renderHook(() => useRun('org-1', ''), { wrapper });
    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  // RES-WEB-3b: the canvas's resync fallback needs to gate this query on more
  // than just "orgId/flowRunId present" — it must also stay off while SSE is
  // healthy. `enabled: false` must short-circuit the query even when
  // orgId/flowRunId are both non-empty.
  it('does not fetch when enabled:false is passed, even with valid ids', () => {
    const { result } = renderHook(
      () => useRun('org-1', 'run-1', { enabled: false }),
      { wrapper },
    );
    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('fetches when enabled:true is passed explicitly (same as default)', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: { flowRunId: 'run-1', status: 'RUNNING' } });
    const { result } = renderHook(
      () => useRun('org-1', 'run-1', { enabled: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledTimes(1);
  });
});
