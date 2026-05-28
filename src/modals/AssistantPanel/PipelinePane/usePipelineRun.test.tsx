import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RunEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { usePipelineRun } from './usePipelineRun';
import { useAssistantStore } from '@/stores/assistantStore';

// Capture the callbacks passed to fetchEventSource so the test can drive
// the stream synchronously. The implementation calls onmessage(ev) per
// event line, where ev = { event, data, id }.
interface SseHooks {
  onmessage?: (ev: { event: string; data: string; id?: string }) => void;
}
const sseHooks: SseHooks = {};

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn(async (_url: string, opts: { onmessage?: (ev: unknown) => void }) => {
    sseHooks.onmessage = opts.onmessage as SseHooks['onmessage'];
    // Hold the promise open so consumers see the subscription as live.
    return new Promise<void>(() => {});
  }),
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
      pushEvent({ type: 'vertex-started', runId: 'run-abc', vertexId: 'v-1', ts: '2026-05-15T10:00:00.000Z' });
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-1')).toBe('building');
    });

    act(() => {
      pushEvent({ type: 'vertex-built', runId: 'run-abc', vertexId: 'v-1', ts: '2026-05-15T10:00:00.250Z' }, '2');
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-1')).toBe('built');
      expect(result.current.vertexDurationMs.get('v-1')).toBe(250);
    });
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
        error: { errorType: 'HTTPError', message: 'oops' },
      });
    });
    await waitFor(() => {
      expect(result.current.vertexStatus.get('v-2')).toBe('failed');
      expect(result.current.vertexError.get('v-2')).toEqual({
        errorType: 'HTTPError',
        message: 'oops',
      });
    });
  });

  it('run-finished sets terminal runStatus', async () => {
    useAssistantStore.setState({ testRunId: 'run-abc' });
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await waitFor(() => expect(sseHooks.onmessage).toBeDefined());
    act(() => {
      pushEvent({ type: 'run-finished', runId: 'run-abc', ts: '2026-05-15T10:00:01.000Z', status: 'SUCCEEDED' });
    });
    await waitFor(() => {
      expect(result.current.runStatus).toBe('succeeded');
    });
  });
});
