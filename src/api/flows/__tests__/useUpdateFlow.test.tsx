import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useUpdateFlow } from '../useUpdateFlow';
import { WebhookSecretCacheProvider } from '@/pages/FlowsCanvasPage/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({
  client: { patch: vi.fn() },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WebhookSecretCacheProvider>{children}</WebhookSecretCacheProvider>
  </QueryClientProvider>
);

describe('useUpdateFlow', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('writes signing triggerSecret into the cache on success', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { flowId: 'f1', triggerSecrets: { wh1: { signingSecret: 'sig-1' } } },
    });
    const { result } = renderHook(() => {
      const mut = useUpdateFlow('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ name: 'x' });
    await waitFor(() => expect(result.current.cache.get('wh1')?.signing).toBe('sig-1'));
  });

  it('writes both signing and polling triggerSecrets into the cache on success', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { flowId: 'f1', triggerSecrets: { wh1: { signingSecret: 'sig-1', pollingSecret: 'poll-1' } } },
    });
    const { result } = renderHook(() => {
      const mut = useUpdateFlow('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ name: 'x' });
    await waitFor(() => expect(result.current.cache.get('wh1')).toEqual({ signing: 'sig-1', polling: 'poll-1' }));
  });

  it('does not touch cache when triggerSecrets absent', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { flowId: 'f1' },
    });
    const { result } = renderHook(() => {
      const mut = useUpdateFlow('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ name: 'x' });
    expect(result.current.cache.get('wh1')).toBeUndefined();
  });
});
