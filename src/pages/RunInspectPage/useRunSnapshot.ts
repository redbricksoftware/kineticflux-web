import { useMemo } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { loopIterationsOf } from '@kineticflux/shared-dto/runs/loopIterationPath';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { httpStatusOf } from '@/lib/httpError';
import { useRun } from '@/api/runs/useRun';
import { isTerminalVertexResultStatus, useAreVertexResultsCapped, useVertexResults, type FlowRunVertexResultRow } from '@/api/runs/useVertexResults';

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

/**
 * True when a non-terminal row is a BUG-QA-5 write-convergence stub (svc's
 * payload writer beat its run-events consumer) rather than a genuinely
 * unreported vertex — see `FlowRunVertexResultRow`'s doc comment. Undefined
 * (server predates the field) is treated as "not a stub", which keeps the
 * pre-existing incomplete-run behavior for those rows unchanged.
 */
function isPendingEventSyncStub(r: FlowRunVertexResultRow): boolean {
  return r.pendingEventSync === true;
}

/**
 * Identity of one selected vertex result. `loopIterationPath` is the addressing
 * key (R2) — nested-loop iterations share an `iterationIndex`, so the index
 * alone cannot name one of them. `iterationIndex` rides along because it stays
 * the DISPLAYED value and is the fallback for rows that carry no path.
 */
export interface VertexSelection {
  vertexId: string;
  iterationIndex: number | null;
  loopIterationPath: string | null;
}

/** Normalizes a result row to its selection identity. */
export function vertexSelectionOf(r: FlowRunVertexResultRow): VertexSelection {
  return {
    vertexId: r.vertexId,
    iterationIndex: r.iterationIndex,
    loopIterationPath: iterationPathOf(r),
  };
}

/**
 * The row's iteration path, or null when it has none. The DTO field is OPTIONAL
 * (absent on servers predating svc's `toDTO` mapping) and NULLABLE (non-loop
 * vertices, and rows predating the column), and both mean the same thing here —
 * "no path, fall back to the index". Never read absence as "not in a loop".
 */
export function iterationPathOf(r: FlowRunVertexResultRow): string | null {
  return r.loopIterationPath ?? null;
}

/**
 * Which item of its loop a row belongs to, or null outside loops. Use it among the
 * rows of one loop: a step in several loops has a tag for the loop in its path
 * (`'L0123456789ab.2.0'`), the other steps of the same item have none.
 */
export function loopItemOf(r: FlowRunVertexResultRow): string | null {
  const path = iterationPathOf(r);
  return path === null ? (r.iterationIndex?.toString() ?? null) : loopIterationsOf(path);
}

/**
 * Path of iteration `index` of the SAME loop that produced `path`.
 *
 * Iteration paths are the dot-joined chain of ancestor iteration indices,
 * outermost-first, so two iterations of one loop differ only in their LAST
 * segment — `'1.0'` and `'1.2'` are iterations 0 and 2 of an inner loop running
 * inside outer iteration 1. Replacing that segment therefore names a sibling
 * exactly (the tag of a step in several loops stays), which is what lets a caller holding one row address the others
 * without having fetched them.
 *
 * Returns null when there is no path to derive from, so the caller falls back
 * to plain `iterationIndex` addressing.
 */
export function siblingIterationPath(path: string | null, index: number | null): string | null {
  if (path === null || index === null) return null;
  const segments = path.split('.');
  segments[segments.length - 1] = String(index);
  return segments.join('.');
}

/**
 * Groups key for `dedupeVertexResults`. Loop-body iterations get one group per
 * `loopIterationPath`, falling back to `iterationIndex` for rows without one.
 *
 * Path-first is what makes nested loops correct: an inner-loop body vertex runs
 * outer x inner times and every row carries only the INNERMOST index, so keying
 * on `iterationIndex` collapsed genuinely distinct iterations into one group and
 * `pickWinningRow` then discarded all but one. A non-nested loop's path is just
 * the index rendered as a string, so its grouping is unchanged — and a path of
 * `'0'` deliberately lands in the same bucket as a pathless `iterationIndex: 0`,
 * since those are the same logical iteration reported by different server builds.
 *
 * Non-loop vertices normally carry `iterationIndex: null` — but a wire-contract
 * bug (fixed upstream; legacy rows persist in existing DBs) additionally wrote an
 * `iterationIndex: 0, eventSeq: '0'` BUILDING stub for every non-loop vertex,
 * alongside the real NULL-keyed row. That stub is folded into the NULL row's
 * group BEFORE the path is consulted — the R2 backfill set its path to `'0'`
 * (from `iterationIndex::text`), which would otherwise split the pair back apart
 * and undo the fold. Loop iteration 0 always carries a non-null loopVertexId and
 * is unaffected.
 */
function vertexGroupKey(r: FlowRunVertexResultRow): string {
  const isLegacyNonLoopStub =
    r.loopVertexId === null && r.iterationIndex === 0 && r.eventSeq === '0';
  if (isLegacyNonLoopStub) return `${r.vertexId}::null`;

  const path = iterationPathOf(r);
  if (path !== null) return `${r.vertexId}::${path}`;

  const iterationKey = r.iterationIndex === null ? 'null' : String(r.iterationIndex);
  return `${r.vertexId}::${iterationKey}`;
}

function pickWinningRow(rows: FlowRunVertexResultRow[]): FlowRunVertexResultRow {
  if (rows.length === 1) return rows[0]!;
  const terminalRows = rows.filter((r) => isTerminalVertexResultStatus(r.status));
  const candidates = terminalRows.length > 0 ? terminalRows : rows;
  // Tie-break rows of equal terminality (e.g. two terminal rows from a
  // duplicate write) by the highest eventSeq — the most recently reported.
  return candidates.reduce((latest, r) => (BigInt(r.eventSeq) > BigInt(latest.eventSeq) ? r : latest));
}

/**
 * Collapses `vertexResults` to one row per logical (vertexId, loopIterationPath)
 * pair — falling back to iterationIndex for pathless rows — preferring a
 * terminal-status row over a BUILDING/PENDING one. Defends the UI against
 * backend duplicate rows (see `vertexGroupKey`) regardless of whether the
 * upstream bug has been cleaned up in a given org's data.
 */
export function dedupeVertexResults(
  results: readonly FlowRunVertexResultRow[],
): FlowRunVertexResultRow[] {
  const groups = new Map<string, FlowRunVertexResultRow[]>();
  for (const r of results) {
    const key = vertexGroupKey(r);
    const bucket = groups.get(key);
    if (bucket) bucket.push(r);
    else groups.set(key, [r]);
  }

  const deduped: FlowRunVertexResultRow[] = [];
  for (const rows of groups.values()) {
    deduped.push(pickWinningRow(rows));
  }
  return deduped;
}

export interface RunSnapshotState {
  flowRun: FlowRun | undefined;
  vertexResults: FlowRunVertexResultRow[];
  isLoading: boolean;
  /**
   * True while the run is still active and the hook is polling for updates.
   * Becomes false the moment the run transitions to a terminal status.
   */
  isPolling: boolean;
  /** Why the run or its results cannot be shown at all. */
  error: Error | null;
  /** Both can be shown, but asking again failed: what is shown may be old. */
  isRefreshError: boolean;
  isFetching: boolean;
  /**
   * True when the run is terminal but has no vertex-result rows — indicates
   * an older run that pre-dates the persistence consumer deployment.
   * Callers should render a "Per-vertex data not captured" banner.
   */
  truncated: boolean;
  /**
   * True when the run is terminal but at least one deduped vertex-result row
   * is still non-terminal (BUILDING/PENDING) for a reason OTHER than
   * write-convergence lag — the worker was interrupted (or a legacy stub row
   * was never cleaned up) before reporting all steps. Excludes rows counted
   * by `pendingSync` (see below), so this never fires on a run that has
   * actually finished cleanly. Callers should render an "incomplete data"
   * banner; vertices that DID report remain fully inspectable.
   */
  incomplete: boolean;
  /**
   * True when the run is terminal but at least one deduped vertex-result row
   * is `pendingEventSync: true` (BUG-QA-5) — svc's payload writer inserted the
   * row before its run-events consumer wrote the real status/timings. The run
   * may already have finished successfully; this is NOT evidence of an
   * interrupted worker. Callers should render a neutral "waiting for run
   * events" state, not the `incomplete` banner. Self-healing: `useVertexResults`
   * keeps polling while this is true and it flips to `false` once the real
   * row lands.
   */
  pendingSync: boolean;
  /** True when the run has more results than svc sends: a step without one may have run. */
  capped: boolean;
  /** Asks again for the run, and for its results if these could not be fetched. */
  refetch: () => Promise<void>;
}

function isRefusal(error: unknown): boolean {
  const status = httpStatusOf(error);
  return status === 403 || status === 404;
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
      const { data, error } = query.state;
      // Without a run, asking again would show the loading page in place of the error each
      // time. And who may not see it, or asks for one that is gone, gets no other answer.
      if (error && (!data || isRefusal(error))) return false;
      return isTerminalRunStatus((data as FlowRun | undefined)?.status) ? false : POLL_MS;
    },
  });

  const terminal = isTerminalRunStatus(runQuery.data?.status);

  const vertexResultsQuery = useVertexResults(orgId, flowRunId, {
    enabled: terminal,
  });
  const capped = useAreVertexResultsCapped(orgId, flowRunId);

  const isLoading =
    runQuery.isLoading || (terminal && vertexResultsQuery.isLoading);
  // A query keeps its data when a later request fails (web-921-01), which is of use in an
  // outage, but not when svc says that this person may not see the run, or that it is gone.
  const failedToShow = [runQuery, vertexResultsQuery].find((q) => q.error && (q.data === undefined || isRefusal(q.error)));
  const error = (failedToShow?.error ?? null) as Error | null;
  const isRefreshError = !error && (runQuery.isError || vertexResultsQuery.isError);

  const rawVertexResults: FlowRunVertexResultRow[] = useMemo(
    () => vertexResultsQuery.data ?? [],
    [vertexResultsQuery.data],
  );

  // Dedupe centrally so every consumer (canvas borders, eye-icon gate,
  // inspector panel, loop drawer) sees a truthful one-row-per-logical-vertex
  // view regardless of backend data quality (see `vertexGroupKey`).
  const vertexResults: FlowRunVertexResultRow[] = useMemo(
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
      vertexResults.some((r) => !isTerminalVertexResultStatus(r.status) && !isPendingEventSyncStub(r))
    );
  }, [runQuery.data, vertexResults]);

  const pendingSync = useMemo(() => {
    const run = runQuery.data;
    if (!run) return false;
    return (
      isTerminalRunStatus(run.status) &&
      vertexResults.some((r) => !isTerminalVertexResultStatus(r.status) && isPendingEventSyncStub(r))
    );
  }, [runQuery.data, vertexResults]);

  const isPolling = Boolean(runQuery.data) && !terminal;

  return {
    flowRun: runQuery.data,
    vertexResults,
    isLoading,
    isPolling,
    error,
    isRefreshError,
    isFetching: runQuery.isFetching || vertexResultsQuery.isFetching,
    truncated,
    incomplete,
    pendingSync,
    capped,
    refetch: async () => {
      await runQuery.refetch();
      if (vertexResultsQuery.isError) await vertexResultsQuery.refetch();
    },
  };
}
