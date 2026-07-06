import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useAcknowledgeConsent } from './useAcknowledgeConsent';
import { CONSENT_PENDING_KEY } from './usePendingConsents';

beforeEach(() => {
  vi.clearAllMocks();
});

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe('useAcknowledgeConsent', () => {
  it('posts to /organizations/o1/consent/n1/acknowledge with { noticeVersion } and invalidates pending', async () => {
    vi.mocked(client.post).mockResolvedValue({ data: undefined });
    const qc = makeQC();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useAcknowledgeConsent('o1'), { wrapper: makeWrapper(qc) });

    await act(async () => {
      result.current.mutate({ noticeId: 'n1', noticeVersion: 2 });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.post).toHaveBeenCalledWith('/organizations/o1/consent/n1/acknowledge', { noticeVersion: 2 });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: CONSENT_PENDING_KEY });
  });
});
