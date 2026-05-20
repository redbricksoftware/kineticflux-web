import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTestCredentials } from '../useTestCredentials';
import { testCredentials, testCredentialsForInstance } from '@/api/connectors';

vi.mock('@/api/connectors', () => ({
  testCredentials: vi.fn(),
  testCredentialsForInstance: vi.fn(),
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

  it('create mode (no instanceId): calls testCredentials with orgId, vendor, and fields', async () => {
    const response = { ok: true as const };
    (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

    const { result } = renderHook(() => useTestCredentials('org1', 'adp'), { wrapper });

    const returned = await result.current.mutateAsync({ clientId: 'x' });

    expect(testCredentials).toHaveBeenCalledWith('org1', 'adp', { clientId: 'x' });
    expect(testCredentialsForInstance).not.toHaveBeenCalled();
    expect(returned).toEqual(response);
  });

  it('edit mode (instanceId supplied): calls testCredentialsForInstance with orgId, vendor, instanceId, and fields', async () => {
    const response = { ok: true as const };
    (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

    const { result } = renderHook(() => useTestCredentials('org1', 'adp', 'inst-1'), { wrapper });

    const returned = await result.current.mutateAsync({ clientId: 'newval' });

    expect(testCredentialsForInstance).toHaveBeenCalledWith('org1', 'adp', 'inst-1', { clientId: 'newval' });
    expect(testCredentials).not.toHaveBeenCalled();
    expect(returned).toEqual(response);
  });

  it('edit mode with empty fields (no user input): calls testCredentialsForInstance with empty patch', async () => {
    const response = { ok: true as const };
    (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

    const { result } = renderHook(() => useTestCredentials('org1', 'stripe', 'inst-2'), { wrapper });

    await result.current.mutateAsync({});

    expect(testCredentialsForInstance).toHaveBeenCalledWith('org1', 'stripe', 'inst-2', {});
  });
});
