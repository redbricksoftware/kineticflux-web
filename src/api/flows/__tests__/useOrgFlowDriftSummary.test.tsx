import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useOrgFlowDriftSummary } from '../useOrgFlowDriftSummary';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

describe('useOrgFlowDriftSummary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reshapes items into a Map keyed by flowId', async () => {
    (client.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { items: [{ flowId: 'f1', draftCount: 2, publishedCount: 0, publishedBreaking: false }] },
    });
    const { result } = renderHook(() => useOrgFlowDriftSummary('org1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.get('f1')).toEqual({ flowId: 'f1', draftCount: 2, publishedCount: 0, publishedBreaking: false });
    expect(client.get).toHaveBeenCalledWith('/organizations/org1/flow-drift-summary');
  });

  it('is disabled for empty orgId', () => {
    const { result } = renderHook(() => useOrgFlowDriftSummary(''), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(client.get).not.toHaveBeenCalled();
  });
});
