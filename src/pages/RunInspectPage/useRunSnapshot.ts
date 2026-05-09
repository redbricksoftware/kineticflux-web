import { useMemo } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/dist/runs/flowRunVertexResult.dto';
import { useRun } from '@/api/runs/useRun';
import { useVertexResults } from '@/api/runs/useVertexResults';

const TERMINAL_STATUSES: ReadonlySet<RunStatusENUM> = new Set([
  RunStatusENUM.SUCCEEDED,
  RunStatusENUM.FAILED,
  RunStatusENUM.CANCELLED,
  RunStatusENUM.TIMED_OUT,
]);

/** True when the run is still active and vertex results are not yet complete. */
function isRunningOrQueued(run: FlowRun | undefined): boolean {
  if (!run) return false;
  return run.status === RunStatusENUM.RUNNING || run.status === RunStatusENUM.QUEUED;
}

export interface RunSnapshotState {
  flowRun: FlowRun | undefined;
  vertexResults: FlowRunVertexResultDTO[];
  isLoading: boolean;
  error: Error | null;
  /**
   * True when the run is terminal but has no vertex-result rows — indicates
   * an older run that pre-dates the persistence consumer deployment.
   * Callers should render a "Per-vertex data not captured" banner.
   */
  truncated: boolean;
}

/**
 * Composes useRun + useVertexResults into a single snapshot state object.
 * The `truncated` flag is true when a terminal run has zero vertex results
 * (pre-persistence-consumer runs).
 */
export function useRunSnapshot(orgId: string, flowRunId: string): RunSnapshotState {
  const runQuery = useRun(orgId, flowRunId);
  const vertexResultsQuery = useVertexResults(orgId, flowRunId);

  const isLoading = runQuery.isLoading || vertexResultsQuery.isLoading;
  const error = (runQuery.error ?? vertexResultsQuery.error) as Error | null;

  const vertexResults: FlowRunVertexResultDTO[] = useMemo(
    () => vertexResultsQuery.data ?? [],
    [vertexResultsQuery.data],
  );

  const truncated = useMemo(() => {
    const run = runQuery.data;
    if (!run) return false;
    const isTerminal = TERMINAL_STATUSES.has(run.status);
    return isTerminal && !isRunningOrQueued(run) && vertexResults.length === 0;
  }, [runQuery.data, vertexResults.length]);

  return {
    flowRun: runQuery.data,
    vertexResults,
    isLoading,
    error,
    truncated,
  };
}
