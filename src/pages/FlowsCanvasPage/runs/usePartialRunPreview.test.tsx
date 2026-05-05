import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { usePartialRunPreview } from './usePartialRunPreview';

const wrap = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe('usePartialRunPreview', () => {
  it('POSTs targetVertexId to /runs/partial/preview and returns reuse-eligibility data', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial/preview', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({
          reusable: ['v-B', 'v-C'],
          mustReExecute: ['v-A'],
          lastRunAt: '2026-05-03T12:00:00.000Z',
        });
      }),
    );

    const { result } = renderHook(
      () => usePartialRunPreview({ orgId: 'o', flowId: 'f' }),
      { wrapper: wrap },
    );
    let response: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
    await act(async () => {
      response = await result.current.mutateAsync({ targetVertexId: 'v-A' });
    });

    expect(capturedBody).toEqual({ targetVertexId: 'v-A' });
    expect(response).toEqual({
      reusable: ['v-B', 'v-C'],
      mustReExecute: ['v-A'],
      lastRunAt: '2026-05-03T12:00:00.000Z',
    });
  });

  it('throws on non-2xx', async () => {
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial/preview', () =>
        HttpResponse.json({ code: 'NO_PRIOR_RUN' }, { status: 400 }),
      ),
    );

    const { result } = renderHook(
      () => usePartialRunPreview({ orgId: 'o', flowId: 'f' }),
      { wrapper: wrap },
    );
    await expect(result.current.mutateAsync({ targetVertexId: 'trig-1' })).rejects.toMatchObject({
      response: { status: 400, data: { code: 'NO_PRIOR_RUN' } },
    });
  });
});
