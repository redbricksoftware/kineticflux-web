import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { flowInterfaceQueryKey } from '../useFlowInterface';
import { usePublishFlow } from '../usePublishFlow';
import { flowComponentDriftQueryKey } from '../useFlowComponentDrift';
import { flowQueryKey } from '../useFlow';
import { orgFlowDriftSummaryQueryKey } from '../useOrgFlowDriftSummary';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({ client: { post: vi.fn() } }));

describe('usePublishFlow', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('invalidates the flow and component-drift queries on success', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { flowId: 'f1', publishedVersionId: 'v2', publishedVersionNumber: 2, publishedAt: 'now' },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => usePublishFlow('org1', 'f1'), { wrapper });
    await result.current.mutateAsync(undefined);
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowQueryKey('org1', 'f1') });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowComponentDriftQueryKey('org1', 'f1') });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowInterfaceQueryKey('org1', 'f1') });
    });
  });

  it('invalidates the org drift summary on publish', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { flowId: 'f1', publishedVersionId: 'v2', publishedVersionNumber: 2, publishedAt: 'now' },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => usePublishFlow('org1', 'f1'), { wrapper });
    await result.current.mutateAsync(undefined);
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: orgFlowDriftSummaryQueryKey('org1') });
    });
  });

  it('names the version that is meant, when there is one (web-918-01)', async () => {
    vi.mocked(client.post).mockResolvedValue({ data: {} });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => usePublishFlow('org1', 'f1'), { wrapper });
    await result.current.mutateAsync('v7');
    expect(client.post).toHaveBeenLastCalledWith('/organizations/org1/flows/f1/publish', { expectedVersionId: 'v7' });
    await result.current.mutateAsync(undefined);
    expect(client.post).toHaveBeenLastCalledWith('/organizations/org1/flows/f1/publish', undefined);
  });
});
