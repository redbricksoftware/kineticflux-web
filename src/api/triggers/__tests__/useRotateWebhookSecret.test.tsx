import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useRotateWebhookSecret } from '../useRotateWebhookSecret';
import { WebhookSecretCacheProvider, useWebhookSecretCache } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({
  client: { patch: vi.fn() },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WebhookSecretCacheProvider>{children}</WebhookSecretCacheProvider>
  </QueryClientProvider>
);

describe('useRotateWebhookSecret', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('PATCHes the rotate-by-vertex endpoint and updates the cache', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', signingSecret: 'new-secret' },
    });
    const { result } = renderHook(() => {
      const mut = useRotateWebhookSecret('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ vertexId: 'wh1' });
    await waitFor(() => expect(result.current.cache.get('wh1')).toBe('new-secret'));
    expect(client.patch).toHaveBeenCalledWith('/organizations/org1/flows/f1/triggers/by-vertex/wh1/rotate');
  });

  it('does not update cache when server returns no signingSecret', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', signingSecret: null },
    });
    const { result } = renderHook(() => {
      const mut = useRotateWebhookSecret('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });
    await result.current.mut.mutateAsync({ vertexId: 'wh1' });
    expect(result.current.cache.has('wh1')).toBe(false);
  });
});
