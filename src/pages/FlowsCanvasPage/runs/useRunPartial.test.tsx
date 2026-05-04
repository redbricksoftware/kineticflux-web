import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useRunPartial } from './useRunPartial';

const wrap = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe('useRunPartial', () => {
  it('POSTs targetVertexId to /partial and returns flowRunId', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-1', kind: 'PARTIAL' });
      }),
    );

    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    let response: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => { response = await result.current.mutateAsync({ targetVertexId: 'v-A' }); });

    expect(capturedBody).toEqual({ targetVertexId: 'v-A' });
    expect(response).toEqual({ flowRunId: 'r-1', kind: 'PARTIAL' });
  });

  it('throws on non-2xx', async () => {
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', () =>
        HttpResponse.json({ code: 'INVALID_PARTIAL_TARGET' }, { status: 400 }),
      ),
    );

    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    await expect(result.current.mutateAsync({ targetVertexId: 'trig-1' })).rejects.toThrow();
  });
});
