import { useMemo } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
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

// Per-vertex terminal statuses — the runner has finished reporting this
// vertex (success, failure, or otherwise). BUILDING/PENDING mean the row is
// still in flight — legitimate mid-run, but a sign of incomplete data once
// the RUN itself has reached a terminal status (see `incomplete` below).
const VERTEX_TERMINAL_STATUSES: ReadonlySet<VertexResultStatusENUM> = new Set([
  VertexResultStatusENUM.BUILT,
  VertexResultStatusENUM.CACHED,
  VertexResultStatusENUM.FAILED,
  VertexResultStatusENUM.FAILED_HANDLED,
  VertexResultStatusENUM.CANCELLED,
  VertexResultStatusENUM.SKIPPED,
  VertexResultStatusENUM.TIMED_OUT,
]);

function isTerminalVertexResultStatus(status: VertexResultStatusENUM): boolean {
  return VERTEX_TERMINAL_STATUSES.has(status);
}

/**
 * Groups key for `dedupeVertexResults`. Loop-body iterations (loopVertexId
 * set) get one group per iterationIndex. Non-loop vertices normally carry
 * `iterationIndex: null` — but a wire-contract bug (fixed upstream; legacy
 * rows persist in existing DBs) additionally wrote an `iterationIndex: 0,
 * eventSeq: '0'` BUILDING stub for every non-loop vertex, alongside the real
 * NULL-keyed row. Fold that stub into the NULL row's group so the pair
 * collapses to one logical vertex; loop iteration 0 (which always carries a
 * non-null loopVertexId) is unaffected.
 */
function vertexGroupKey(r: FlowRunVertexResultDTO): string {
  const isLegacyNonLoopStub =
    r.loopVertexId === null && r.iterationIndex === 0 && r.eventSeq === '0';
  const iterationKey =
    r.iterationIndex === null || isLegacyNonLoopStub ? 'null' : String(r.iterationIndex);
  return `${r.vertexId}::${iterationKey}`;
}

function pickWinningRow(rows: FlowRunVertexResultDTO[]): FlowRunVertexResultDTO {
  if (rows.length === 1) return rows[0]!;
  const terminalRows = rows.filter((r) => isTerminalVertexResultStatus(r.status));
  const candidates = terminalRows.length > 0 ? terminalRows : rows;
  // Tie-break rows of equal terminality (e.g. two terminal rows from a
  // duplicate write) by the highest eventSeq — the most recently reported.
  return candidates.reduce((latest, r) => (BigInt(r.eventSeq) > BigInt(latest.eventSeq) ? r : latest));
}

/**
 * Collapses `vertexResults` to one row per logical (vertexId, iterationIndex)
 * pair, preferring a terminal-status row over a BUILDING/PENDING one. Defends
 * the UI against backend duplicate rows (see `vertexGroupKey`) regardless of
 * whether the upstream bug has been cleaned up in a given org's data.
 */
export function dedupeVertexResults(
  results: readonly FlowRunVertexResultDTO[],
): FlowRunVertexResultDTO[] {
  const groups = new Map<string, FlowRunVertexResultDTO[]>();
  for (const r of results) {
    const key = vertexGroupKey(r);
    const bucket = groups.get(key);
    if (bucket) bucket.push(r);
    else groups.set(key, [r]);
  }

  const deduped: FlowRunVertexResultDTO[] = [];
  for (const rows of groups.values()) {
    deduped.push(pickWinningRow(rows));
  }
  return deduped;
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
  /**
   * True when the run is terminal but at least one deduped vertex-result row
   * is still non-terminal (BUILDING/PENDING) — the worker was interrupted (or
   * a legacy stub row was never cleaned up) before reporting all steps.
   * Callers should render an "incomplete data" banner; vertices that DID
   * report remain fully inspectable.
   */
  incomplete: boolean;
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

  const rawVertexResults: FlowRunVertexResultDTO[] = useMemo(
    () => vertexResultsQuery.data ?? [],
    [vertexResultsQuery.data],
  );

  // Dedupe centrally so every consumer (canvas borders, eye-icon gate,
  // inspector panel, loop drawer) sees a truthful one-row-per-logical-vertex
  // view regardless of backend data quality (see `vertexGroupKey`).
  const vertexResults: FlowRunVertexResultDTO[] = useMemo(
    () => dedupeVertexResults(rawVertexResults),
    [rawVertexResults],
  );

  const truncated = useMemo(() => {
    const run = runQuery.data;
    if (!run) return false;
    return isTerminalRunStatus(run.status) && vertexResults.length === 0;
  }, [runQuery.data, vertexResults.length]);

  const incomplete = useMemo(() => {
    const run = runQuery.data;
    if (!run) return false;
    return (
      isTerminalRunStatus(run.status) &&
      vertexResults.some((r) => !isTerminalVertexResultStatus(r.status))
    );
  }, [runQuery.data, vertexResults]);

  const isPolling = Boolean(runQuery.data) && !terminal;

  return {
    flowRun: runQuery.data,
    vertexResults,
    isLoading,
    isPolling,
    error,
    truncated,
    incomplete,
    refetch: async () => {
      await runQuery.refetch();
    },
  };
}
