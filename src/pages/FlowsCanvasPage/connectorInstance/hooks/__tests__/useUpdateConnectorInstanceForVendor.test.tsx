import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useUpdateConnectorInstanceForVendor } from '../useUpdateConnectorInstanceForVendor';
import { updateConnectorInstanceForVendor } from '@/api/connectors';

vi.mock('@/api/connectors', () => ({
  testCredentials: vi.fn(),
  updateConnectorInstanceForVendor: vi.fn(),
}));

function makeWrapper(queryClient: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useUpdateConnectorInstanceForVendor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls updateConnectorInstanceForVendor with orgId, vendor, instanceId, and patch', async () => {
    const response = { id: 'inst1', name: 'new' };
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => useUpdateConnectorInstanceForVendor('org1', 'adp', 'inst1'),
      { wrapper: makeWrapper(queryClient) },
    );

    await result.current.mutateAsync({ name: 'new' });

    expect(updateConnectorInstanceForVendor).toHaveBeenCalledWith('org1', 'adp', 'inst1', {
      name: 'new',
    });
  });

  it('invalidates the connectors-instances list query (matching useConnectorInstances queryKey) on success', async () => {
    const response = { id: 'inst1', name: 'new' };
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(
      () => useUpdateConnectorInstanceForVendor('org1', 'adp', 'inst1'),
      { wrapper: makeWrapper(queryClient) },
    );

    await result.current.mutateAsync({ name: 'new' });

    // The invalidation key must match connectorInstancesQueryKey(orgId) from
    // useConnectorInstances — ['connectors', 'instances', orgId] — so the
    // ConnectorsPage table refreshes after an edit Save (bug #22).
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ['connectors', 'instances', 'org1'],
      });
    });
  });
});
