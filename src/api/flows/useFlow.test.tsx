import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { AxiosError } from 'axios';
import { useFlow } from './useFlow';

const mockGetFlow = vi.fn();
vi.mock('@/api/flows', () => ({
  getFlow: (...args: unknown[]) => mockGetFlow(...args),
}));

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe('useFlow', () => {
  beforeEach(() => {
    mockGetFlow.mockReset();
  });

  it.each([403, 404])('does not retry on HTTP %i', async (status) => {
    mockGetFlow.mockRejectedValue(
      new AxiosError('err', undefined, undefined, undefined, { status } as never),
    );
    const { result } = renderHook(() => useFlow('org-1', 'missing-flow'), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockGetFlow).toHaveBeenCalledTimes(1);
  });

  it('retries once on transient 500 errors', async () => {
    mockGetFlow.mockRejectedValue(
      new AxiosError('err', undefined, undefined, undefined, { status: 500 } as never),
    );
    const { result } = renderHook(() => useFlow('org-1', 'flow-1'), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockGetFlow).toHaveBeenCalledTimes(2);
  });
});
