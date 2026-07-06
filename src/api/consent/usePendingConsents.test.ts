import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { usePendingConsents } from './usePendingConsents';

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

describe('usePendingConsents', () => {
  it('fetches /organizations/o1/consent/pending and returns data', async () => {
    const data: PendingConsentNoticeDTO[] = [
      {
        noticeId: 'n1',
        key: 'tos',
        title: 'Terms',
        body: 'Body',
        version: 2,
        gateType: 'APP_WIDE',
        featureKey: null,
        minAckRole: null,
        ackMode: 'PER_USER',
        frequency: 'ONCE',
        canSign: true,
        satisfied: false,
      } as unknown as PendingConsentNoticeDTO,
    ];
    vi.mocked(client.get).mockResolvedValue({ data });
    const qc = makeQC();

    const { result } = renderHook(() => usePendingConsents('o1'), { wrapper: makeWrapper(qc) });

    await waitFor(() => expect(result.current.data).toEqual(data));
    expect(client.get).toHaveBeenCalledWith('/organizations/o1/consent/pending');
  });

  it('does not fetch when orgId is null', () => {
    const qc = makeQC();

    const { result } = renderHook(() => usePendingConsents(null), { wrapper: makeWrapper(qc) });

    expect(result.current.isFetching).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });
});
