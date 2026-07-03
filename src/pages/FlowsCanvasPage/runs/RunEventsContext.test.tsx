import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import {
  RunEventsProvider,
  useRunNodeStatusContext,
  useRunLogsContext,
  RunNodeStatusContext,
  RunLogsContext,
} from './RunEventsContext';
import type { RunNodeStatusState, RunLogsState } from './RunEventsContext';

interface CapturedCall {
  init: { onmessage?: (ev: { event: string; data: string; id: string }) => void };
}
const captured: CapturedCall[] = [];

// Stub fetchEventSource so useRunEvents doesn't open a real connection, but
// still lets tests dispatch synthetic SSE frames via the captured onmessage.
vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((_url: string, init: CapturedCall['init']) => {
    captured.push({ init });
    return new Promise(() => {});
  }),
  EventStreamContentType: 'text/event-stream',
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({ accessToken: 'test-token', refreshAccessToken: vi.fn() }),
  },
}));

function dispatch(call: CapturedCall, type: string, data: unknown, id = '1-0') {
  call.init.onmessage?.({ event: type, data: JSON.stringify(data), id });
}

function DisplayStatus() {
  const { runStatus, vertexStatus } = useRunNodeStatusContext();
  return (
    <div>
      <span data-testid="run-status">{runStatus}</span>
      <span data-testid="vertex-count">{vertexStatus.size}</span>
    </div>
  );
}

function DisplayLogs() {
  const { logs } = useRunLogsContext();
  return <span data-testid="log-count">{logs.length}</span>;
}

describe('RunNodeStatusContext / RunLogsContext', () => {
  it('provides idle default state without a provider', () => {
    render(<DisplayStatus />);
    expect(screen.getByTestId('run-status')).toHaveTextContent('idle');
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('0');
  });

  it('provides an empty logs default without a provider', () => {
    render(<DisplayLogs />);
    expect(screen.getByTestId('log-count')).toHaveTextContent('0');
  });

  it('provides state from RunEventsProvider', () => {
    captured.length = 0;
    render(
      <RunEventsProvider orgId="org-1" flowRunId="fr-1">
        <DisplayStatus />
      </RunEventsProvider>,
    );
    // With a stub EventSource, no events dispatched — stays idle.
    expect(screen.getByTestId('run-status')).toHaveTextContent('idle');
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('0');
  });

  it('passes children through', () => {
    render(
      <RunEventsProvider orgId="org-1" flowRunId={null}>
        <span data-testid="child">hello</span>
      </RunEventsProvider>,
    );
    expect(screen.getByTestId('child')).toHaveTextContent('hello');
  });

  it('passes a custom node-status object via direct context injection', () => {
    const mockState: RunNodeStatusState = {
      runStatus: 'running',
      vertexStatus: new Map([['v1', 'building']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      loopProgress: new Map(),
    };
    render(
      <RunNodeStatusContext.Provider value={mockState}>
        <DisplayStatus />
      </RunNodeStatusContext.Provider>,
    );
    expect(screen.getByTestId('run-status')).toHaveTextContent('running');
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('1');
  });

  it('passes a custom logs object via direct context injection', () => {
    const mockLogs: RunLogsState = {
      logs: [{ vertexId: 'v1', level: 'info', message: 'hi', ts: 1, seq: 0 }],
    };
    render(
      <RunLogsContext.Provider value={mockLogs}>
        <DisplayLogs />
      </RunLogsContext.Provider>,
    );
    expect(screen.getByTestId('log-count')).toHaveTextContent('1');
  });

  // WEB-PERF-008: a `log` SSE frame must re-render ONLY RunLogsContext
  // consumers, not RunNodeStatusContext consumers — that's the whole point of
  // splitting the context. Verified end-to-end through the real
  // RunEventsProvider (not a hand-built mock), counting actual renders.
  it('WEB-PERF-008: a log-only SSE event re-renders the logs consumer but not the node-status consumer', () => {
    captured.length = 0;

    // Render counters are plain closure variables mutated during render — an
    // intentional impurity used ONLY as a test diagnostic to observe actual
    // React re-render counts; not a pattern used in product code.
    const counts = { status: 0, logs: 0 };
    function StatusProbe() {
      const { runStatus, vertexStatus } = useRunNodeStatusContext();
      // eslint-disable-next-line react-hooks/immutability -- test-only render-count probe, not product code
      counts.status += 1;
      return (
        <div>
          <span data-testid="run-status">{runStatus}</span>
          <span data-testid="vertex-count">{vertexStatus.size}</span>
        </div>
      );
    }
    function LogsProbe() {
      const { logs } = useRunLogsContext();
      // eslint-disable-next-line react-hooks/immutability -- test-only render-count probe, not product code
      counts.logs += 1;
      return <span data-testid="log-count">{logs.length}</span>;
    }

    render(
      <RunEventsProvider orgId="org-1" flowRunId="fr-1">
        <StatusProbe />
        <LogsProbe />
      </RunEventsProvider>,
    );
    const call = captured[0]!;
    const statusRendersAfterMount = counts.status;
    const logsRendersAfterMount = counts.logs;

    act(() => {
      dispatch(call, 'log', { type: 'log', vertexId: 'v1', level: 'info', message: 'hello', ts: 1 });
    });

    expect(screen.getByTestId('log-count')).toHaveTextContent('1');
    expect(counts.logs).toBeGreaterThan(logsRendersAfterMount);
    // The node-status probe must NOT re-render for a log-only event.
    expect(counts.status).toBe(statusRendersAfterMount);

    act(() => {
      dispatch(call, 'vertex-started', { type: 'vertex-started', runId: 'fr-1', vertexId: 'v1', ts: 't' });
    });

    // A real status event DOES re-render the node-status probe.
    expect(screen.getByTestId('vertex-count')).toHaveTextContent('1');
    expect(counts.status).toBeGreaterThan(statusRendersAfterMount);
  });
});
