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
import { useGlobalSearch } from '../useGlobalSearch';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useGlobalSearch — trim gate', () => {
  it('is disabled for whitespace-only query "  "', () => {
    const { result } = renderHook(() => useGlobalSearch('  '), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('is disabled for single-char trimmed query "a "', () => {
    const { result } = renderHook(() => useGlobalSearch('a '), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });

  it('is enabled for two-char trimmed query "ab"', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: { items: [] } });

    const { result } = renderHook(() => useGlobalSearch('ab'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('is enabled for padded two-char query "ab " (trimmed)', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: { items: [] } });

    const { result } = renderHook(() => useGlobalSearch('ab '), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('uses the trimmed value in the query key and request params', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: { items: [] } });

    renderHook(() => useGlobalSearch('foo '), { wrapper });

    await waitFor(() => expect(vi.mocked(client.get)).toHaveBeenCalled());

    expect(client.get).toHaveBeenCalledWith(
      '/platform/search',
      expect.objectContaining({ params: expect.objectContaining({ q: 'foo', limit: 20 }) }),
    );
  });

  it('"foo " and "foo" send the same trimmed request param (no cache fragmentation)', async () => {
    // Both inputs trim to "foo". The hook uses the trimmed value in the key
    // and request so padded and non-padded queries hit the same cache entry.
    // Assert both inputs produce an identical GET call (trimmed q='foo').
    vi.mocked(client.get).mockResolvedValue({ data: { items: [] } });

    renderHook(() => useGlobalSearch('foo'), { wrapper });
    await waitFor(() => expect(vi.mocked(client.get)).toHaveBeenCalled());

    const firstCall = vi.mocked(client.get).mock.calls[0];
    expect(firstCall![1]).toEqual(
      expect.objectContaining({ params: expect.objectContaining({ q: 'foo' }) }),
    );

    vi.clearAllMocks();
    vi.mocked(client.get).mockResolvedValue({ data: { items: [] } });

    renderHook(() => useGlobalSearch('foo '), { wrapper });
    await waitFor(() => expect(vi.mocked(client.get)).toHaveBeenCalled());

    const secondCall = vi.mocked(client.get).mock.calls[0];
    // Padded variant must also send q='foo', not q='foo '
    expect(secondCall![1]).toEqual(
      expect.objectContaining({ params: expect.objectContaining({ q: 'foo' }) }),
    );
  });
});
