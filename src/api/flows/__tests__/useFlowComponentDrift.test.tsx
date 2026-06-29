import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useFlowComponentDrift } from '../useFlowComponentDrift';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));

// Import after mock registration
const { client } = await import('@/api/client');

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe('useFlowComponentDrift', () => {
  it('calls GET /component-drift and returns the report DTO', async () => {
    (client.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        draft: { flowVersionId: 'fv', computedAt: 'now', drift: [] },
        published: { flowVersionId: null, computedAt: 'now', drift: [] },
      },
    });

    const { result } = renderHook(() => useFlowComponentDrift('org', 'flow'), {
      wrapper: wrap(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith(
      '/organizations/org/flows/flow/component-drift',
    );
    expect(result.current.data?.draft.drift).toEqual([]);
  });

  it('is disabled when enabled=false', () => {
    const { result } = renderHook(
      () => useFlowComponentDrift('org', 'flow', false),
      { wrapper: wrap() },
    );
    expect(result.current.fetchStatus).toBe('idle');
  });
});
