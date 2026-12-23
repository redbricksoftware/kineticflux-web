import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useDropdownOptions, stableStringify } from './useDropdownOptions';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({
  client: { post: vi.fn() },
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('stableStringify', () => {
  it('produces identical output for objects with different key insertion order', () => {
    const a = stableStringify({ b: 2, a: 1 });
    const b = stableStringify({ a: 1, b: 2 });
    expect(a).toBe(b);
  });

  it('sorts keys recursively in nested objects', () => {
    const a = stableStringify({ z: { y: 1, x: 2 }, w: 3 });
    const b = stableStringify({ w: 3, z: { x: 2, y: 1 } });
    expect(a).toBe(b);
  });

  it('preserves array order (arrays are order-significant)', () => {
    const a = stableStringify([1, 2, 3]);
    const b = stableStringify([3, 2, 1]);
    expect(a).not.toBe(b);
  });
});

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
      { isRead: true },
    );
  });

  it('uses the same query key for inputs objects with different insertion order (cache-hit)', async () => {
    (client.post as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { options: [{ value: 'gpt-4o' }] },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const w = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    // First call with key order {a:1, b:2}
    const { result: r1 } = renderHook(
      () =>
        useDropdownOptions({
          orgId: 'o',
          componentName: 'llm',
          inputName: 'model',
          inputs: { a: '1', b: '2' },
          enabled: true,
        }),
      { wrapper: w },
    );
    await waitFor(() => expect(r1.current.isSuccess).toBe(true));

    // Second call with reversed key order {b:2, a:1} — should hit the cache
    const callCountBefore = (client.post as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
    const { result: r2 } = renderHook(
      () =>
        useDropdownOptions({
          orgId: 'o',
          componentName: 'llm',
          inputName: 'model',
          inputs: { b: '2', a: '1' },
          enabled: true,
        }),
      { wrapper: w },
    );
    await waitFor(() => expect(r2.current.isSuccess).toBe(true));
    // No additional fetch — served from cache
    expect((client.post as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callCountBefore);
  });
});
