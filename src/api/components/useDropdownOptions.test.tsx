import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useDropdownOptions } from './useDropdownOptions';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({
  client: { post: vi.fn() },
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('useDropdownOptions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not fetch when enabled=false', () => {
    renderHook(
      () =>
        useDropdownOptions({
          orgId: 'o',
          componentName: 'llm',
          inputName: 'model',
          inputs: { provider: 'ollama' },
          enabled: false,
        }),
      { wrapper },
    );
    expect(client.post).not.toHaveBeenCalled();
  });

  it('fetches when enabled and posts the inputs snapshot', async () => {
    (client.post as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { options: [{ value: 'llama3.2:latest' }] },
    });
    const { result } = renderHook(
      () =>
        useDropdownOptions({
          orgId: 'o',
          componentName: 'llm',
          inputName: 'model',
          inputs: { provider: 'ollama' },
          enabled: true,
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data?.options).toEqual([{ value: 'llama3.2:latest' }]));
    expect(client.post).toHaveBeenCalledWith(
      `/organizations/o/components/llm/inputs/model/options`,
      { inputs: { provider: 'ollama' } },
    );
  });
});
