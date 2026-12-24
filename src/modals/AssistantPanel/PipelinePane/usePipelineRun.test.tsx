import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RunEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { usePipelineRun } from './usePipelineRun';
import { useAssistantStore } from '@/stores/assistantStore';

// Capture the callbacks passed to fetchEventSource so the test can drive
// the stream synchronously. The implementation calls onmessage(ev) per
// event line, where ev = { event, data, id }.
interface SseHooks {
  onclose?: () => void;
  onmessage?: (ev: { event: string; data: string; id?: string }) => void;
}
const sseHooks: SseHooks = {};
// Record the headers the wrapper seeds on each fetchEventSource invocation so a
// test can assert the reconnect carries the LATEST Last-Event-ID (read live
// from getLastEventId), not the snapshot captured at first connect.
const fetchCalls: Array<{ headers?: Record<string, string> }> = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn(
    async (
      _url: string,
      opts: {
        onmessage?: (ev: unknown) => void;
        onclose?: () => void;
        onerror?: (err: unknown) => unknown;
        headers?: Record<string, string>;
      },
    ) => {
      sseHooks.onmessage = opts.onmessage as SseHooks['onmessage'];
      // As in the library: what onclose throws goes to onerror, and the stream is opened again.
      sseHooks.onclose = () => {
        try {
          opts.onclose?.();
        } catch (err) {
          opts.onerror?.(err);
        }
      };
      // Snapshot the headers the wrapper seeded at connect time (includes
      // Last-Event-ID read live from getLastEventId()).
      fetchCalls.push({ headers: { ...opts.headers } });
      // Hold the promise open so consumers see the subscription as live.
      return new Promise<void>(() => {});
    },
  ),
  EventStreamContentType: 'text/event-stream',
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: Object.assign(
    () => '',
    {
      getState: () => ({
        accessToken: 'tok',
        refreshAccessToken: vi.fn(),
      }),
    },
  ),
}));

const runFlowMutate = vi.fn<(args: { inputs: Record<string, unknown>; mode: string }) => Promise<{ flowRunId: string }>>();

vi.mock('@/api/flows/useRunFlow', () => ({
  useRunFlow: () => ({
    mutateAsync: runFlowMutate,
    isPending: false,
  }),
}));

function pushEvent(evt: RunEvent, id = '1') {
  sseHooks.onmessage?.({ event: 'message', data: JSON.stringify(evt), id });
}

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('usePipelineRun', () => {
  beforeEach(() => {
    sseHooks.onmessage = undefined;
    sseHooks.onclose = undefined;
    server.use(
      http.get('*/organizations/:orgId/runs/:runId', () => HttpResponse.json({ status: 'RUNNING' })),
      http.get('*/organizations/:orgId/runs/:runId/vertex-results', () => HttpResponse.json([])),
    );
    fetchCalls.length = 0;
    runFlowMutate.mockReset();
    runFlowMutate.mockResolvedValue({ flowRunId: 'run-abc' });
    useAssistantStore.setState({
      testRunId: null,
      composerDraft: '',
    });
  });

  it('kickOff parses JSON, POSTs, and writes testRunId into the store', async () => {
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await act(async () => {
      await result.current.kickOff('{"foo":1}');
    });
    expect(runFlowMutate).toHaveBeenCalledWith({ inputs: { foo: 1 }, mode: 'test' });
    expect(useAssistantStore.getState().testRunId).toBe('run-abc');
  });

  it('kickOff rejects on invalid JSON and does NOT call the mutation', async () => {
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await expect(
      act(async () => {
        await result.current.kickOff('not json');
      }),
    ).rejects.toThrow(/invalid-json/);
    expect(runFlowMutate).not.toHaveBeenCalled();
  });

  it('SSE events populate per-vertex status and durationMs from event timestamps', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });

    // Drive a start/build pair for vertex v-1
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());
    act(() => {
      pushEvent({ type: 'vertex-started', runId: 'run-abc', vertexId: 'v-1', ts: '2026-05-15T10:00:00.000Z', category: 'terminal' });
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-1')).toBe('building');
    });

    act(() => {
      pushEvent({ type: 'vertex-built', runId: 'run-abc', vertexId: 'v-1', ts: '2026-05-15T10:00:00.250Z', category: 'terminal' }, '2');
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-1')).toBe('built');
      expect(result.current.vertexDurationMs.get('v-1')).toBe(250);
    });
  });

  // web-026-03
  it('knows how a run ended before the pane was opened', async () => {
    server.use(
      http.get('*/organizations/org-1/runs/run-abc', () => HttpResponse.json({ flowRunId: 'run-abc', status: 'FAILED' })),
      http.get('*/organizations/org-1/runs/run-abc/vertex-results', () =>
        HttpResponse.json([{ vertexId: 'v-1', status: 'BUILT', durationMs: 40 }, { vertexId: 'v-2', status: 'FAILED', durationMs: 7, error: { message: 'oops' } }]),
      ),
    );
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    expect(result.current.isInFlight).toBe(true);
    await waitFor(() => expect(result.current).toMatchObject({ runStatus: 'failed', isInFlight: false }));
    await waitFor(() => expect(Object.fromEntries(result.current.vertexStatus)).toEqual({ 'v-1': 'built', 'v-2': 'failed' }));
    expect(Object.fromEntries(result.current.vertexDurationMs)).toEqual({ 'v-1': 40, 'v-2': 7 });
    expect(result.current.vertexError.get('v-2')).toEqual({ message: 'oops' });
  });

  it('does not wait for a run that neither the stream nor svc knows any more', async () => {
    server.use(http.get('*/organizations/org-1/runs/run-abc', () => new HttpResponse(null, { status: 404 })));
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onclose).toBeDefined());
    act(() => sseHooks.onclose!());
    await waitFor(() => expect(result.current.isInFlight).toBe(false));
  });

  it('failed events populate vertexError', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());
    act(() => {
      pushEvent({
        type: 'vertex-failed',
        runId: 'run-abc',
        vertexId: 'v-2',
        ts: '2026-05-15T10:00:00.000Z',
        category: 'terminal',
        error: { errorType: 'HTTPError', code: null, message: 'oops', retryable: false, userMessage: null },
      });
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-2')).toBe('failed');
      expect(result.current.vertexError.get('v-2')).toEqual({
        errorType: 'HTTPError',
        code: null,
        message: 'oops',
        retryable: false,
        userMessage: null,
      });
    });
  });

  it('run-finished sets terminal runStatus', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());
    act(() => {
      pushEvent({ type: 'run-finished', runId: 'run-abc', ts: '2026-05-15T10:00:01.000Z', status: 'SUCCEEDED', category: 'terminal' });
    });
    await waitFor(() => {
      expect(result.current.runStatus).toBe('succeeded');
    });
  });

  it('first connect carries no Last-Event-ID header (fresh cursor)', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(fetchCalls).toHaveLength(1));
    expect(fetchCalls[0]?.headers?.['Last-Event-ID']).toBeUndefined();
  });

  it('switching to a new run resets the cursor — no stale Last-Event-ID leaks across runs', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());
    // Advance the cursor on the first run.
    act(() => {
      pushEvent({ type: 'vertex-started', runId: 'run-abc', vertexId: 'v-1', ts: '2026-05-15T10:00:00.000Z', category: 'terminal' }, '5');
    });
    // Switch runs — the new stream must NOT resume from run-abc's id '5'.
    act(() => {
      useAssistantStore.setState({ testRunId: 'run-def' });
    });
    await waitFor(() => expect(fetchCalls).toHaveLength(2));
    expect(fetchCalls[1]?.headers?.['Last-Event-ID']).toBeUndefined();
  });

  // web-16-F5: coverage for cancelled/skipped status + duration, testRunId
  // reset clearing the maps, and AbortController cleanup on unmount.

  it('vertex-cancelled sets status and duration', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());

    act(() => {
      pushEvent({ type: 'vertex-started', runId: 'run-abc', vertexId: 'v-c', ts: '2026-05-15T10:00:00.000Z', category: 'terminal' });
    });
    act(() => {
      pushEvent({ type: 'vertex-cancelled', runId: 'run-abc', vertexId: 'v-c', ts: '2026-05-15T10:00:00.300Z', category: 'terminal' });
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-c')).toBe('cancelled');
      expect(result.current.vertexDurationMs.get('v-c')).toBe(300);
    });
  });

  it('vertex-skipped sets status and duration', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());

    act(() => {
      pushEvent({ type: 'vertex-started', runId: 'run-abc', vertexId: 'v-s', ts: '2026-05-15T10:00:00.000Z', category: 'terminal' });
    });
    act(() => {
      pushEvent({
        type: 'vertex-skipped',
        runId: 'run-abc',
        vertexId: 'v-s',
        ts: '2026-05-15T10:00:00.100Z',
        reason: 'upstream-failed',
        category: 'terminal',
      } as RunEvent);
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-s')).toBe('skipped');
      expect(result.current.vertexDurationMs.get('v-s')).toBe(100);
    });
  });

  it('setting testRunId back to null resets the maps to INITIAL', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());

    // Populate some state
    act(() => {
      pushEvent({ type: 'vertex-started', runId: 'run-abc', vertexId: 'v-1', ts: '2026-05-15T10:00:00.000Z', category: 'terminal' });
    });
    await waitFor(() => expect(result.current.vertexStatus.size).toBeGreaterThan(0));

    // Clearing testRunId must reset to INITIAL
    act(() => {
      useAssistantStore.setState({ testRunId: null });
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.size).toBe(0);
      expect(result.current.vertexError.size).toBe(0);
      expect(result.current.vertexDurationMs.size).toBe(0);
      expect(result.current.runStatus).toBe('idle');
    });
  });

  it('unmount aborts the AbortController (stream is torn down)', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    // Capture the signal passed to the mock so we can assert it was aborted on unmount.
    let capturedSignal: AbortSignal | null = null;
    const { fetchEventSource: mockFes } = await import('@microsoft/fetch-event-source');
    (mockFes as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (_url: string, opts: { signal?: AbortSignal }) => {
        capturedSignal = opts.signal ?? null;
        return new Promise<void>(() => {}); // hold open
      },
    );

    const { unmount } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(capturedSignal).not.toBeNull());

    unmount();
    // React's useEffect cleanup runs synchronously on unmount
    expect(capturedSignal!.aborted).toBe(true);
  });
});
