import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import type React from 'react';
import { createElement } from 'react';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Mock fetchEventSource so useRunEvents doesn't open real connections
const fetchEventSourceMock = vi.fn(() => new Promise<void>(() => {}));
vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: (...args: unknown[]) => fetchEventSourceMock(...(args as [])),
  EventStreamContentType: 'text/event-stream',
}));

// Mock the axios client
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
  },
}));

import { AxiosError, AxiosHeaders } from 'axios';
import { client } from '@/api/client';
import { structuredServerCodeOf } from '@/lib/httpError';
import { useRunStepsTrace } from '../useRunStepsTrace';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  return wrapper;
}

function makeTextBlock(text = 'hello'): VertexContentBlockEvent {
  return {
    type: 'vertex-content-block',
    category: 'content',
    runId: 'run-1',
    vertexId: 'agent-1',
    ts: '2026-05-23T21:14:32.001Z',
    block: { type: 'text-delta', text },
  };
}

/**
 * useRunEvents asks for the run itself too, as long as its stream is not open (RES-WEB-3b), so the answers
 * go by the address. The run is over there: one that runs would lead to the live path.
 */
function mockClientGet(trace: () => string) {
  vi.mocked(client.get).mockImplementation((async (url: string) => {
    if (url.endsWith('/step-trace')) return { data: trace() };
    if (url.includes('/vertex-results')) return { data: [] };
    return { data: { flowRunId: 'run-1', status: 'SUCCEEDED' } };
  }) as typeof client.get);
}
/** The body is text, as the trace is asked for as text. */
const refuse = (status: number, body?: object) => () => {
  throw new AxiosError('refused', undefined, undefined, undefined, { status, data: body ? JSON.stringify(body) : '', statusText: '', headers: {}, config: { headers: new AxiosHeaders() } });
};
const linesOf = (...blocks: unknown[]) => () => blocks.map((b) => `${typeof b === 'string' ? b : JSON.stringify(b)}\n`).join('');
const show = (...args: [vertexId?: string, liveExpected?: boolean]) => renderHook(() => useRunStepsTrace('org-1', 'run-1', ...args), { wrapper: makeWrapper() }).result;

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useRunStepsTrace', () => {
  it('says that there is no trace when svc has none, or none any more', async () => {
    mockClientGet(refuse(404));
    const result = show();
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.blocks).toEqual([]);
  });

  it('says that it could not be loaded when the store does not answer', async () => {
    mockClientGet(refuse(502));
    const result = show();
    await waitFor(() => expect(result.current.status).toBe('error'), { timeout: 3000 });
  });

  it.each([429, 503])('tries again once by itself when svc sends too many (%i), after the time that svc asks for (web-932-03, svc-1014-04)', async (status) => {
    vi.useFakeTimers();
    try {
      const answer = vi.fn(refuse(status, { code: 'STEP_TRACE_BUSY', message: 'Not now.', retryAfterSeconds: 30 }));
      mockClientGet(answer as unknown as () => string);
      const result = show(undefined, false);
      await act(() => vi.advanceTimersByTimeAsync(29_000));
      expect(answer).toHaveBeenCalledTimes(1);
      expect(result.current).toMatchObject({ status: 'loading', triesAgainInSeconds: 30 });
      expect(structuredServerCodeOf(result.current.error)).toBe('STEP_TRACE_BUSY');

      await act(() => vi.advanceTimersByTimeAsync(2_000));
      expect(answer).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe('error');
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(answer).toHaveBeenCalledTimes(2);

      mockClientGet(linesOf(makeTextBlock()));
      act(() => result.current.retry());
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(result.current).toMatchObject({ status: 'replay', blocks: [{ vertexId: 'agent-1' }] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads the trace of a finished run through svc, the only origin that the content security policy allows', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    mockClientGet(linesOf(makeTextBlock('hello'), makeTextBlock('world')));
    const result = show();
    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks.map(({ block }) => block)).toEqual([{ type: 'text-delta', text: 'hello' }, { type: 'text-delta', text: 'world' }]);
    expect(result.current.malformedLineCount).toBe(0);
    // Longer than svc takes at the most, not the 20 s of other requests. As text: a trace of one line would be read as JSON otherwise. With the signal, so that leaving the page ends it (W19).
    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/run-1/step-trace', { signal: expect.any(AbortSignal), responseType: 'text', timeout: 310_000 });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it.each([[refuse(404), 'unavailable', 2], [linesOf(makeTextBlock('hello')), 'replay', 1]] as const)('asks again soon only when there was none, which may not be stored yet (%#)', async (answer, status, asked) => {
    mockClientGet(answer);
    const wrapper = makeWrapper();
    const open = () => renderHook(() => useRunStepsTrace('org-1', 'run-1'), { wrapper });
    const first = open();
    await waitFor(() => expect(first.result.current.status).toBe(status));
    first.unmount();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11_000 });
    try {
      open();
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(vi.mocked(client.get).mock.calls.filter(([url]) => url.endsWith('/step-trace'))).toHaveLength(asked);
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts the lines that are no JSON', async () => {
    mockClientGet(linesOf(makeTextBlock('good'), 'NOT_VALID_JSON'));
    const result = show();
    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks).toHaveLength(1);
    expect(result.current.malformedLineCount).toBe(1);
  });

  it('does not open a second SSE when liveExpected=false (W27b)', async () => {
    mockClientGet(refuse(404));
    const result = show(undefined, false);
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(fetchEventSourceMock).not.toHaveBeenCalled();
  });

  it('filters blocks by vertexId when provided', async () => {
    mockClientGet(linesOf(makeTextBlock('agent1 text'), { ...makeTextBlock('agent2 text'), vertexId: 'agent-2' }));
    const result = show('agent-1');
    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks.map(({ vertexId }) => vertexId)).toEqual(['agent-1']);
  });

  it('has the marker of a line that was left out in the view of each step: svc cannot tell whose it was (web-932-02)', async () => {
    const marker = { vertexId: '', ts: '', block: { type: 'error', reason: 'unknown', message: 'This part of the trace is too large to be shown.' } };
    mockClientGet(linesOf({ ...makeTextBlock(), vertexId: 'agent-2' }, marker));
    const result = show('agent-1');
    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks).toEqual([marker]);
  });
});
