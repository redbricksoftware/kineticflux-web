import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useRunEvents } from '@/api/runs/useRunEvents';
import { useRunSnapshot } from '../useRunSnapshot';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
vi.mock('@/api/sse/authenticatedFetchEventSource', () => ({
  authenticatedFetchEventSource: () => new Promise(() => {}),
  FatalError: class extends Error {},
}));

/** What svc has at the moment. */
function svcHas(runStatus: string, vertexStatus: string) {
  vi.mocked(client.get).mockImplementation((url: string) =>
    Promise.resolve({ data: url.endsWith('/vertex-results') ? [{ flowRunVertexResultId: 'r', vertexId: 'v1', status: vertexStatus }] : { flowRunId: 'fr-1', status: runStatus } }));
}
const setup = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
};

it('the inspector shows how a run ended that the canvas saw while it went on (web-005-02, web-056-01)', async () => {
  const wrapper = setup();
  svcHas('RUNNING', 'BUILDING');
  const canvas = renderHook(() => useRunEvents('o', 'fr-1'), { wrapper });
  await waitFor(() => expect(canvas.result.current.vertexStatus.get('v1')).toBe('building'));
  canvas.unmount();

  svcHas('SUCCEEDED', 'BUILT');
  const inspector = renderHook(() => useRunSnapshot('o', 'fr-1'), { wrapper });
  await waitFor(() => expect(inspector.result.current.vertexResults[0]?.status).toBe('BUILT'), { timeout: 5000 });
  expect(inspector.result.current).toMatchObject({ incomplete: false, truncated: false });
});

it('the canvas shows how the steps ended when it learns from svc, not from the stream, that the run is over', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    svcHas('RUNNING', 'BUILDING');
    const { result } = renderHook(() => useRunEvents('o', 'fr-1'), { wrapper: setup() });
    await waitFor(() => expect(result.current.vertexStatus.get('v1')).toBe('building'));
    // The last poll before the end still finds the step at work.
    svcHas('SUCCEEDED', 'BUILDING');
    await vi.advanceTimersByTimeAsync(4100);
    svcHas('SUCCEEDED', 'BUILT');
    await waitFor(() => expect(result.current.runStatus).toBe('succeeded'));
    await vi.advanceTimersByTimeAsync(4100);
    await waitFor(() => expect(result.current.vertexStatus.get('v1')).toBe('built'));
  } finally {
    vi.useRealTimers();
  }
});

it.each(['run', 'results'])('keeps the run when the %s cannot be loaded again, and says so (web-921-01)', async (what) => {
  const isResults = (url: string) => url.endsWith('/vertex-results');
  svcHas('SUCCEEDED', 'BUILT');
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useRunSnapshot('o', 'fr-1'), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.vertexResults).toHaveLength(1));
  expect(result.current).toMatchObject({ error: null, isRefreshError: false });

  const works = vi.mocked(client.get).getMockImplementation()!;
  vi.mocked(client.get).mockImplementation((url: string) => (isResults(url) === (what === 'results') ? Promise.reject(new Error('500')) : works(url)));
  await act(() => qc.invalidateQueries());
  await waitFor(() => expect(result.current.isRefreshError).toBe(true));
  expect(result.current.error).toBeNull();
  expect(result.current.flowRun?.flowRunId).toBe('fr-1');
  expect(result.current.vertexResults).toHaveLength(1);

  svcHas('SUCCEEDED', 'BUILT');
  await act(() => result.current.refetch());
  await waitFor(() => expect(result.current.isRefreshError).toBe(false));
});
