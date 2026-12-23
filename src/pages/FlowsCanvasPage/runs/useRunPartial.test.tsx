import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useRunPartial } from './useRunPartial';
import { useAlertStore } from '@/stores/alertStore';

const wrap = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe('useRunPartial', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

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

  it('has the lists of runs asked for again (web-005-08)', async () => {
    server.use(http.post('/organizations/:orgId/flows/:flowId/runs/partial', () => HttpResponse.json({ flowRunId: 'r-1', kind: 'PARTIAL' })));
    const qc = new QueryClient();
    qc.setQueryData(['runs', 'o', 50], []);
    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
    await act(async () => { await result.current.mutateAsync({ targetVertexId: 'v-A' }); });
    expect(qc.getQueryState(['runs', 'o', 50])!.isInvalidated).toBe(true);
  });

  it('forwards reuseStrategy in the body when provided', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-2', kind: 'PARTIAL' });
      }),
    );

    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    await act(async () => {
      await result.current.mutateAsync({ targetVertexId: 'v-A', reuseStrategy: 'REUSE' });
    });

    expect(capturedBody).toEqual({ targetVertexId: 'v-A', reuseStrategy: 'REUSE' });
  });

  it('omits reuseStrategy from the body when not provided', async () => {
    let capturedBody: unknown;
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ flowRunId: 'r-3', kind: 'PARTIAL' });
      }),
    );

    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    await act(async () => {
      await result.current.mutateAsync({ targetVertexId: 'v-A' });
    });

    expect(capturedBody).toEqual({ targetVertexId: 'v-A' });
    expect((capturedBody as Record<string, unknown>).reuseStrategy).toBeUndefined();
  });

  it('says which secret an agent may not have, under the translated reason (D16)', async () => {
    const message = 'Secret Billing DB is not allowed on agents. Ask someone who manages secrets.';
    server.use(http.post('/organizations/:orgId/flows/:flowId/runs/partial', () => HttpResponse.json({ code: 'SECRET_NOT_ALLOWED', message }, { status: 409 })));
    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    await act(async () => { await result.current.mutateAsync({ targetVertexId: 'v-A' }).catch(() => {}); });
    expect(useAlertStore.getState().alerts).toMatchObject([{ variant: 'error', title: expect.stringMatching(/A secret in this flow is not allowed on agents/), description: message }]);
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

  // web-24-F1: rejected partial-run mutation must push an error toast via alertStore
  it('pushes an error toast on 422 validation failure (web-24-F1)', async () => {
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', () =>
        HttpResponse.json({ message: 'Vertex not found in flow' }, { status: 422 }),
      ),
    );

    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    await act(async () => {
      result.current.mutate({ targetVertexId: 'v-missing' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    expect(alerts[0]!.title).toBeTruthy();
  });

  it('pushes an error toast on 5xx server failure (web-24-F1)', async () => {
    server.use(
      http.post('/organizations/:orgId/flows/:flowId/runs/partial', () =>
        HttpResponse.json({ message: 'Internal error' }, { status: 500 }),
      ),
    );

    const { result } = renderHook(() => useRunPartial({ orgId: 'o', flowId: 'f' }), { wrapper: wrap });
    await act(async () => {
      result.current.mutate({ targetVertexId: 'v-A' });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
  });
});
