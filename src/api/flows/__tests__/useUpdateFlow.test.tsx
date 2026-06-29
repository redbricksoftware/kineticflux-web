import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useUpdateFlow } from '../useUpdateFlow';
import { WebhookSecretCacheProvider } from '@/pages/FlowsCanvasPage/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { client } from '@/api/client';
import { flowComponentDriftQueryKey } from '../useFlowComponentDrift';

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

  // SECURITY (web-04-F4): plaintext webhook secrets MUST stay heap-only.
  // They must never be written to localStorage/sessionStorage (XSS-readable).
  // This test locks the heap-only contract — a regression that persisted the
  // cache to storage would fail here.
  it('webhook secrets are NEVER written to localStorage or sessionStorage after bulkSet', async () => {
    const signingSecret = 'sig-plaintext-secret-value';
    const pollingSecret = 'poll-plaintext-secret-value';
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: {
        flowId: 'f1',
        triggerSecrets: {
          wh1: { signingSecret, pollingSecret },
        },
      },
    });
    const { result } = renderHook(() => {
      const mut = useUpdateFlow('org1', 'f1');
      const cache = useWebhookSecretCache();
      return { mut, cache };
    }, { wrapper });

    await result.current.mut.mutateAsync({ name: 'x' });
    await waitFor(() => expect(result.current.cache.get('wh1')?.signing).toBe(signingSecret));

    // Assert secrets are NOT in any browser storage (heap-only contract).
    const lsSnapshot = JSON.stringify(
      Object.keys(localStorage).reduce<Record<string, string>>((acc, k) => {
        acc[k] = localStorage.getItem(k) ?? '';
        return acc;
      }, {}),
    );
    expect(lsSnapshot).not.toContain(signingSecret);
    expect(lsSnapshot).not.toContain(pollingSecret);

    const ssSnapshot = JSON.stringify(
      Object.keys(sessionStorage).reduce<Record<string, string>>((acc, k) => {
        acc[k] = sessionStorage.getItem(k) ?? '';
        return acc;
      }, {}),
    );
    expect(ssSnapshot).not.toContain(signingSecret);
    expect(ssSnapshot).not.toContain(pollingSecret);
  });

  // Invalidate the component-drift query on save so the canvas "Updates N" badge
  // refetches the server-computed drift after an Upgrade All + Save (no refresh).
  it('invalidates the component-drift query on success', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { flowId: 'f1' } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const driftWrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <WebhookSecretCacheProvider>{children}</WebhookSecretCacheProvider>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateFlow('org1', 'f1'), { wrapper: driftWrapper });
    await result.current.mutateAsync({ name: 'x' });
    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowComponentDriftQueryKey('org1', 'f1') }),
    );
  });
});
