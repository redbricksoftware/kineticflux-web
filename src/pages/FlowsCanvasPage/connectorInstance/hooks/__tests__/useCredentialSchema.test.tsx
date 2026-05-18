import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useCredentialSchema } from '../useCredentialSchema';
import { fetchCredentialSchema } from '@/api/connectors';

vi.mock('@/api/connectors', () => ({
  fetchCredentialSchema: vi.fn(),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
);

describe('useCredentialSchema', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns schema when vendor is non-null and fetch resolves', async () => {
    const schema = {
      vendor: 'adp',
      testable: true,
      fields: [
        { key: 'clientId', displayName: 'Client ID', type: 'text' as const, required: true },
      ],
    };
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(schema);

    const { result } = renderHook(() => useCredentialSchema('adp'), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(schema));
    expect(fetchCredentialSchema).toHaveBeenCalledWith('adp');
  });

  it('does not fetch when vendor is null', async () => {
    const { result } = renderHook(() => useCredentialSchema(null), { wrapper });

    expect(fetchCredentialSchema).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.fetchStatus).toBe('idle');
  });
});
