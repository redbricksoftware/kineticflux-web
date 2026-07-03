import { useMemo } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { useRun } from '@/api/runs/useRun';
import { useVertexResults } from '@/api/runs/useVertexResults';

const TERMINAL_STATUSES: ReadonlySet<RunStatusENUM> = new Set([
  RunStatusENUM.SUCCEEDED,
  RunStatusENUM.FAILED,
  RunStatusENUM.CANCELLED,
  RunStatusENUM.TIMED_OUT,
]);

const POLL_MS = 3000;

/** True when the run has reached a terminal state and will not change further. */
export function isTerminalRunStatus(status: RunStatusENUM | undefined): boolean {
  return status !== undefined && TERMINAL_STATUSES.has(status);
}

export interface RunSnapshotState {
  flowRun: FlowRun | undefined;
  vertexResults: FlowRunVertexResultDTO[];
  isLoading: boolean;
  /**
   * True while the run is still active and the hook is polling for updates.
   * Becomes false the moment the run transitions to a terminal status.
   */
  isPolling: boolean;
  error: Error | null;
  /**
   * True when the run is terminal but has no vertex-result rows — indicates
   * an older run that pre-dates the persistence consumer deployment.
   * Callers should render a "Per-vertex data not captured" banner.
   */
  truncated: boolean;
  /** Re-fetches the run (used by the in-progress state, where vertex results
   *  are not yet fetched). Does not re-fetch terminal vertex results. */
  refetch: () => Promise<void>;
}

/**
 * Composes useRun + useVertexResults into a single snapshot state object.
 *
 * While the run is non-terminal the hook polls every 3 s and withholds vertex
 * results (there are none yet). Once the run reaches a terminal status polling
 * stops, vertex results are fetched, and `isPolling` becomes false.
 *
 * The `truncated` flag is true when a terminal run has zero vertex results
 * (pre-persistence-consumer runs).
 */
export function useRunSnapshot(orgId: string, flowRunId: string): RunSnapshotState {
  const runQuery = useRun(orgId, flowRunId, {
    refetchInterval: (query) => {
      const status = (query.state.data as FlowRun | undefined)?.status;
      return isTerminalRunStatus(status) ? false : POLL_MS;
    },
  });

  const terminal = isTerminalRunStatus(runQuery.data?.status);

  const vertexResultsQuery = useVertexResults(orgId, flowRunId, {
    enabled: terminal,
  });

  const isLoading =
    runQuery.isLoading || (terminal && vertexResultsQuery.isLoading);
  const error = (runQuery.error ?? vertexResultsQuery.error) as Error | null;

  const vertexResults: FlowRunVertexResultDTO[] = useMemo(
    () => vertexResultsQuery.data ?? [],
    [vertexResultsQuery.data],
  );

  const truncated = useMemo(() => {
    const run = runQuery.data;
    if (!run) return false;
    return isTerminalRunStatus(run.status) && vertexResults.length === 0;
  }, [runQuery.data, vertexResults.length]);

  const isPolling = Boolean(runQuery.data) && !terminal;

  return {
    flowRun: runQuery.data,
    vertexResults,
    isLoading,
    isPolling,
    error,
    truncated,
    refetch: async () => {
      await runQuery.refetch();
    },
  };
}
