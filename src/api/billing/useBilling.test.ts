import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';

// Mock ONLY the HTTP layer (the axios wrapper) — the mutation hooks under
// test run for real, so the Idempotency-Key contract (binding safety
// requirement: same key across retries of one intent, regenerated only after
// success) is exercised against the actual hook logic, not a stubbed-out
// module. Mirrors the existing api-hook test idiom (e.g.
// `src/api/consent/useAcknowledgeConsent.test.ts`).
vi.mock('@/api/client', () => ({
  client: { get: vi.fn(), post: vi.fn() },
}));

import { client } from '@/api/client';
import { useTopUpSession, useManageBillingPortal } from './useBilling';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

function idempotencyKeyFromCall(callIndex: number): string {
  const call = vi.mocked(client.post).mock.calls[callIndex];
  if (!call) throw new Error(`client.post was not called at index ${callIndex}`);
  const config = call[2] as { headers: Record<string, string> };
  const key = config.headers['Idempotency-Key'];
  if (!key) throw new Error(`call ${callIndex} carried no Idempotency-Key header`);
  return key;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useTopUpSession', () => {
  it('sends the correct URL and body, with a UUID Idempotency-Key header', async () => {
    vi.mocked(client.post).mockResolvedValue({ data: { url: 'https://checkout.stripe.com/x' } });
    const qc = makeQC();
    const { result } = renderHook(() => useTopUpSession('org-42'), { wrapper: makeWrapper(qc) });

    await act(async () => {
      await result.current.mutateAsync({ successUrl: 'https://app/success', cancelUrl: 'https://app/cancel' });
    });

    expect(client.post).toHaveBeenCalledWith(
      '/organizations/org-42/token-svc/billing/top-up-session',
      { successUrl: 'https://app/success', cancelUrl: 'https://app/cancel' },
      { headers: { 'Idempotency-Key': expect.stringMatching(UUID_RE) } },
    );
  });

  it('reuses the SAME Idempotency-Key across consecutive failed attempts of the same intent', async () => {
    vi.mocked(client.post)
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce(new Error('network down again'));

    const qc = makeQC();
    const { result } = renderHook(() => useTopUpSession('org-1'), { wrapper: makeWrapper(qc) });
    const body = { successUrl: 'https://app/success', cancelUrl: 'https://app/cancel' };

    await act(async () => {
      await result.current.mutateAsync(body).catch(() => {});
    });
    await act(async () => {
      await result.current.mutateAsync(body).catch(() => {});
    });

    const key1 = idempotencyKeyFromCall(0);
    const key2 = idempotencyKeyFromCall(1);
    expect(key1).toMatch(UUID_RE);
    expect(key2).toBe(key1);
  });

  it('regenerates a DIFFERENT Idempotency-Key only after a successful attempt', async () => {
    vi.mocked(client.post)
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({ data: { url: 'https://checkout.stripe.com/1' } })
      .mockResolvedValueOnce({ data: { url: 'https://checkout.stripe.com/2' } });

    const qc = makeQC();
    const { result } = renderHook(() => useTopUpSession('org-1'), { wrapper: makeWrapper(qc) });
    const body = { successUrl: 'https://app/success', cancelUrl: 'https://app/cancel' };

    // Attempt 1: fails — key A.
    await act(async () => {
      await result.current.mutateAsync(body).catch(() => {});
    });
    // Attempt 2: SAME intent retried, then succeeds — still key A.
    await act(async () => {
      await result.current.mutateAsync(body);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const key1 = idempotencyKeyFromCall(0);
    const key2 = idempotencyKeyFromCall(1);
    expect(key2).toBe(key1);

    // Attempt 3: a NEW intent after the prior success — must be a different key.
    await act(async () => {
      await result.current.mutateAsync(body);
    });
    const key3 = idempotencyKeyFromCall(2);
    expect(key3).toMatch(UUID_RE);
    expect(key3).not.toBe(key1);
  });
});

describe('useManageBillingPortal', () => {
  it('sends the correct URL and body with no Idempotency-Key header (portal-session accepts none)', async () => {
    vi.mocked(client.post).mockResolvedValue({ data: { url: 'https://billing.stripe.com/y' } });
    const qc = makeQC();
    const { result } = renderHook(() => useManageBillingPortal('org-7'), { wrapper: makeWrapper(qc) });

    await act(async () => {
      await result.current.mutateAsync({ returnUrl: 'https://app/billing' });
    });

    expect(client.post).toHaveBeenCalledWith(
      '/organizations/org-7/token-svc/billing/portal-session',
      { returnUrl: 'https://app/billing' },
    );
  });
});
