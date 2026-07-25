import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { useCreateFlow } from '../useCreateFlow';

const mockFlow: Flow = {
  flowId: 'flow-new',
  organizationId: 'org-1',
  name: 'New Flow',
  isActive: true,
  description: null,
  icon: null,
  gradient: null,
  basedOnTemplateId: null,
  basedOnTemplate: null,
  organization: null as never,
  standardFields: null as never,
  publishedVersionId: null,
  publishedVersion: null,
  draftVersionId: null,
  draftVersion: null,
  isLocked: false,
  lockedByUserId: null,
  lockedByUser: null,
  lockedAt: null,
  isEphemeralTestRun: false,
  flowFailureContact: null,
  webhookUrl: null,
  webhookSecretRefId: null,
  proServiceQuoteActive: false,
  deletedByUserId: null,
  deletedByUser: null,
  // AUTODIAG Task 1: new Flow columns (shared-dto pin bump, Task 7)
  autoDiagnoseEnabled: false,
  autoDiagnoseCooldownHours: 1,
};

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children);
  }
  return { wrapper, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useCreateFlow', () => {
  it('POSTs the right body to the right URL and returns Flow', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockFlow });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useCreateFlow('org-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ name: 'New Flow' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/organizations/org-1/flows', { name: 'New Flow' });
    expect(result.current.data).toEqual(mockFlow);
  });

  it('invalidates the flows list query on success', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockFlow });
    // Seed the list query so we can observe invalidation
    vi.mocked(client.get).mockResolvedValue({ data: [] });

    const { wrapper, qc } = makeWrapper();
    const { result } = renderHook(() => useCreateFlow('org-1'), { wrapper });

    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    await act(async () => {
      result.current.mutate({ name: 'New Flow' });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['flows', 'org-1'] }),
    );
  });

  it('throws AxiosError with status on 400', async () => {
    const axiosErr = Object.assign(new Error('Bad Request'), {
      isAxiosError: true,
      response: { status: 400, data: { message: 'name is required' } },
    });
    vi.mocked(client.post).mockRejectedValueOnce(axiosErr);

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useCreateFlow('org-1'), { wrapper });

    await act(async () => {
      result.current.mutate({ name: '' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect((result.current.error as { response?: { status: number } })?.response?.status).toBe(400);
  });
});
