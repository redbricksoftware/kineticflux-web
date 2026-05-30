import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useRotatePollingSecret } from '../useRotatePollingSecret';
import { WebhookSecretCacheProvider } from '@/pages/FlowsCanvasPage/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { client } from '@/api/client';
import { useAlertStore } from '@/stores/alertStore';

vi.mock('@/api/client', () => ({
  client: { patch: vi.fn() },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WebhookSecretCacheProvider>{children}</WebhookSecretCacheProvider>
  </QueryClientProvider>
);

describe('useRotatePollingSecret', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAlertStore.setState({ alerts: [] });
  });

  it('PATCHes the rotate-by-vertex endpoint with { target: polling } and updates polling cache', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', pollingSecret: 'poll-new-key' },
    });
    const { result } = renderHook(() => {
      const mut = useRotatePollingSecret('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ vertexId: 'wh1' });
    await waitFor(() => expect(result.current.cache.get('wh1')?.polling).toBe('poll-new-key'));
    expect(client.patch).toHaveBeenCalledWith(
      '/organizations/org1/flows/f1/triggers/by-vertex/wh1/rotate',
      { target: 'polling' },
    );
  });

  it('does not touch signing cache when rotating polling', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', pollingSecret: 'poll-new-key' },
    });
    const { result } = renderHook(() => {
      const mut = useRotatePollingSecret('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ vertexId: 'wh1' });
    await waitFor(() => expect(result.current.cache.get('wh1')?.polling).toBe('poll-new-key'));
    // signing side was not set
    expect(result.current.cache.get('wh1')?.signing).toBeUndefined();
  });

  it('does not update cache when server returns no pollingSecret', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', pollingSecret: null },
    });
    const { result } = renderHook(() => {
      const mut = useRotatePollingSecret('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ vertexId: 'wh1' });
    expect(result.current.cache.get('wh1')).toBeUndefined();
  });

  it('pushes a "save first" toast when the server returns 404', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 404, data: { message: 'No trigger for vertex' } },
    });
    const { result } = renderHook(() => useRotatePollingSecret('org1', 'f1'), { wrapper });
    await expect(result.current.mutateAsync({ vertexId: 'wh-unsaved' })).rejects.toBeTruthy();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    expect(alerts[0]!.title).toMatch(/save the flow/i);
  });

  it('pushes a generic error toast on non-404 failures', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 500, data: { message: 'boom' } },
    });
    const { result } = renderHook(() => useRotatePollingSecret('org1', 'f1'), { wrapper });
    await expect(result.current.mutateAsync({ vertexId: 'wh1' })).rejects.toBeTruthy();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.title).toMatch(/failed to rotate polling/i);
  });
});
