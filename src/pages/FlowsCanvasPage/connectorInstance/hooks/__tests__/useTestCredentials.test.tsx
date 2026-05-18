import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTestCredentials } from '../useTestCredentials';
import { testCredentials } from '@/api/connectors';

vi.mock('@/api/connectors', () => ({
  testCredentials: vi.fn(),
  updateConnectorInstanceForVendor: vi.fn(),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
);

describe('useTestCredentials', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls testCredentials with orgId, vendor, and fields and returns the response', async () => {
    const response = { ok: true as const };
    (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

    const { result } = renderHook(() => useTestCredentials('org1', 'adp'), { wrapper });

    const returned = await result.current.mutateAsync({ clientId: 'x' });

    expect(testCredentials).toHaveBeenCalledWith('org1', 'adp', { clientId: 'x' });
    expect(returned).toEqual(response);
  });
});
