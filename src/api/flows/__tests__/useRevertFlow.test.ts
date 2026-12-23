import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { flowInterfaceQueryKey } from '../useFlowInterface';
import { useRevertFlow } from '../useFlowVersions';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { flowTriggersQueryKey } from '@/api/triggers';
import { client } from '@/api/client';

const ORG_ID = 'org-1';
const FLOW_ID = 'flow-1';
const VERSION_ID = 'ver-42';

const mockRevertPayload = {
  flowId: FLOW_ID,
  publishedVersionId: VERSION_ID,
  publishedVersionNumber: 42,
  publishedAt: '2026-06-01T00:00:00.000Z',
};

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children);
  }
  return { wrapper, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useRevertFlow', () => {
  it('POSTs to /organizations/:orgId/flows/:flowId/revert/:versionId and returns payload', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockRevertPayload });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useRevertFlow(ORG_ID, FLOW_ID), { wrapper });

    await act(async () => {
      await result.current.revert(VERSION_ID);
    });

    expect(client.post).toHaveBeenCalledWith(
      `/organizations/${ORG_ID}/flows/${FLOW_ID}/revert/${VERSION_ID}`,
    );
  });

  it('returns the revert payload via revert()', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockRevertPayload });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useRevertFlow(ORG_ID, FLOW_ID), { wrapper });

    let returnValue: typeof mockRevertPayload | undefined;
    await act(async () => {
      returnValue = await result.current.revert(VERSION_ID);
    });

    expect(returnValue).toEqual(mockRevertPayload);
  });

  it('invalidates flow detail, flows list, triggers, and flowVersions on success', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockRevertPayload });

    const { wrapper, qc } = makeWrapper();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useRevertFlow(ORG_ID, FLOW_ID), { wrapper });

    await act(async () => {
      await result.current.revert(VERSION_ID);
    });

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(5));
    // What the Run dialog asks for (web-041-08).
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowInterfaceQueryKey(ORG_ID, FLOW_ID) });
    // The triggers follow the published version, which the revert moves.
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: flowTriggersQueryKey(ORG_ID, FLOW_ID) });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flow', ORG_ID, FLOW_ID] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flows', ORG_ID] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['flowVersions', ORG_ID, FLOW_ID] });
  });

  it('exposes a mutation status alongside the revert() alias', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockRevertPayload });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useRevertFlow(ORG_ID, FLOW_ID), { wrapper });

    // The hook must still expose useMutation-derived status fields
    expect(result.current.isPending).toBe(false);

    await act(async () => {
      await result.current.revert(VERSION_ID);
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
