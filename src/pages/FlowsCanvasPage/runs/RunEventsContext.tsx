/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { RunErrorSummary, VertexOutputSummary } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { useRunEvents, type LogEntry, type LoopIterationProgress } from '@/api/runs/useRunEvents';
import type { SSEStatus } from '@/api/sse/useAuthenticatedSSE';
import type { RunStatus, VertexStatus } from '@/lib/runStatus';

/**
 * Run/vertex status slice — read by ComponentNode, VertexRunButton, RunButton,
 * StopButton, RunInspectorPanel, RunErrorPill/Modal, NodeEditorPanel, etc.
 *
 * Kept as a SEPARATE context from RunLogsContext (WEB-PERF-008): svc emits
 * `log` frames liberally, and those only ever change `logs` — every other
 * field is carried over by reference. Splitting the context means an ordinary
 * log line re-renders only LogPanel, not every one of the ~dozen node-status
 * consumers (notably every React.memo'd ComponentNode on the canvas, whose
 * memo a shared combined-object context value used to bypass entirely).
 */
export interface RunNodeStatusState {
  runStatus: RunStatus;
  vertexStatus: ReadonlyMap<string, VertexStatus>;
  vertexErrors: ReadonlyMap<string, RunErrorSummary>;
  vertexOutputSummaries: ReadonlyMap<string, VertexOutputSummary>;
  loopProgress: ReadonlyMap<string, LoopIterationProgress>;
  /** RES-WEB-3a: the canvas's own SSE stream health — see useRunEvents's
   *  RunEventsState.connectionStatus doc comment. Bundled into this context
   *  (not split into a third one) because it changes rarely, unlike `logs`. */
  connectionStatus: SSEStatus;
}

export interface RunLogsState {
  logs: LogEntry[];
}

export const NO_NODE_STATUS: RunNodeStatusState = {
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  loopProgress: new Map(),
  connectionStatus: 'connecting',
};

const EMPTY_LOGS: RunLogsState = { logs: [] };

export const RunNodeStatusContext = createContext<RunNodeStatusState>(NO_NODE_STATUS);
export const RunLogsContext = createContext<RunLogsState>(EMPTY_LOGS);

interface ProviderProps {
  orgId: string;
  flowRunId: string | null;
  /**
   * Optimistic vertex-id to seed as `building` for the current run while we
   * wait for SSE to attach. Only honored when its caller-paired flowRunId
   * matches `flowRunId`; otherwise the caller should pass `null`.
   */
  seedBuildingVertexId?: string | null;
  children: ReactNode;
}

export function RunEventsProvider({ orgId, flowRunId, seedBuildingVertexId, children }: ProviderProps) {
  // WEB-PERF-009: no canvas consumer of this context reads `contentBlocks`
  // (grep confirms every consumer picks runStatus/vertexStatus/vertexErrors/
  // vertexOutputSummaries/loopProgress/logs — never contentBlocks), so skip
  // accumulating it here and avoid re-rendering every consumer on each
  // high-frequency vertex-content-block SSE event during LLM streaming.
  const state = useRunEvents(orgId, flowRunId, seedBuildingVertexId, false);

  // WEB-PERF-008: sliced via useMemo, keyed on the individual fields (not
  // `state` itself). useRunEvents's reducer carries unrelated fields over BY
  // REFERENCE on every event (e.g. a `log` event's branch is `{...prev, logs:
  // appendLogCapped(...)}` — vertexStatus/vertexErrors/vertexOutputSummaries/
  // loopProgress/runStatus keep their prior Map/string references), so a
  // log-only event leaves every dependency below unchanged and this memo
  // keeps its old reference — meaning RunNodeStatusContext consumers do NOT
  // re-render for it. Only an actual status/vertex/loop event produces a new
  // nodeStatus reference. Deliberately excludes `lastEventId`: it is the SSE
  // resume cursor and changes on EVERY event (including plain `log` frames),
  // so including it here would defeat the split — no external consumer reads
  // it (grep confirms), so it stays internal to useRunEvents.
  const nodeStatus = useMemo<RunNodeStatusState>(() => ({
    runStatus: state.runStatus,
    vertexStatus: state.vertexStatus,
    vertexErrors: state.vertexErrors,
    vertexOutputSummaries: state.vertexOutputSummaries,
    loopProgress: state.loopProgress,
    connectionStatus: state.connectionStatus,
  }), [state.runStatus, state.vertexStatus, state.vertexErrors, state.vertexOutputSummaries, state.loopProgress, state.connectionStatus]);

  const logsState = useMemo<RunLogsState>(() => ({ logs: state.logs }), [state.logs]);

  return (
    <RunNodeStatusContext.Provider value={nodeStatus}>
      <RunLogsContext.Provider value={logsState}>
        {children}
      </RunLogsContext.Provider>
    </RunNodeStatusContext.Provider>
  );
}

export function useRunNodeStatusContext(): RunNodeStatusState {
  return useContext(RunNodeStatusContext);
}

export function useRunLogsContext(): RunLogsState {
  return useContext(RunLogsContext);
}
