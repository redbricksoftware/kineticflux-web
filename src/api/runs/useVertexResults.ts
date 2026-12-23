import { useQuery, type UseQueryResult, type UseQueryOptions } from '@tanstack/react-query';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { client } from '@/api/client';

export const vertexResultsQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId, 'vertex-results'] as const;

// Per-vertex terminal statuses — the runner has finished reporting this
// vertex (success, failure, or otherwise). BUILDING/PENDING mean the row is
// still in flight — legitimate mid-run, but a sign of incomplete data once
// the RUN itself has reached a terminal status.
const VERTEX_TERMINAL_STATUSES: ReadonlySet<VertexResultStatusENUM> = new Set([
  VertexResultStatusENUM.BUILT,
  VertexResultStatusENUM.CACHED,
  VertexResultStatusENUM.FAILED,
  VertexResultStatusENUM.FAILED_HANDLED,
  VertexResultStatusENUM.CANCELLED,
  VertexResultStatusENUM.SKIPPED,
  VertexResultStatusENUM.TIMED_OUT,
]);

export function isTerminalVertexResultStatus(status: VertexResultStatusENUM): boolean {
  return VERTEX_TERMINAL_STATUSES.has(status);
}

export interface UseVertexResultsOptions {
  /** When false, the query is skipped entirely. Defaults to true. */
  enabled?: boolean;
  /** For a run that has not ended. Its rows are partial, so they are kept apart from
   *  the final ones, which are cached for good (web-005-02, web-056-01). */
  live?: boolean;
  /** Overrides the default pendingEventSync-based polling policy (see
   *  `vertexResultsRefetchInterval`). RES-WEB-3b: the canvas's REST resync
   *  fallback needs its own poll cadence (every few seconds while its SSE
   *  stream is down/unhealthy), independent of write-convergence lag. */
  refetchInterval?: UseQueryOptions<VertexResultsAnswer, Error, FlowRunVertexResultRow[]>['refetchInterval'];
}

/**
 * The wire shape actually served by `GET .../vertex-results`: the shared
 * `FlowRunVertexResultDTO` plus svc's derived `pendingEventSync` flag (svc's
 * local `FlowRunVertexResultResponseDTO`, not exported from shared-dto — the
 * flag isn't a persisted column, it's svc's own write-convergence state,
 * computed per row on the read path). Extended locally rather than in
 * shared-dto, same pattern as `TemplateDetailDTO & { lockVersion }` /
 * `BudgetExceededErrorDTO & { statusCode }` elsewhere in web for additive
 * svc-only wire fields.
 *
 * `true` means svc has not yet persisted any run-event for this vertex —
 * every field below except payloads is a placeholder (a fabricated `BUILDING`
 * status, no real timings). Never treat a `pendingEventSync` row as "worker
 * interrupted"; it self-heals to `false` (one-way) once svc's run-events
 * consumer writes the real row. Undefined on servers predating this field —
 * treat the same as `false` (existing incomplete-run behavior).
 */
export type FlowRunVertexResultRow = FlowRunVertexResultDTO & { pendingEventSync?: boolean };

// BUG-QA-5 follow-up: how often to re-poll while at least one row is still
// mid-write-convergence (`pendingEventSync: true`). Matches useRunSnapshot's
// own run-status poll cadence (POLL_MS).
const PENDING_EVENT_SYNC_POLL_MS = 3000;
const MAX_UNFINISHED_FETCHES = 5;

/**
 * Pure interval decision for `useVertexResults`, extracted (same shape as
 * `runsRefetchInterval` in `runStatus.ts`) so the policy is unit-testable
 * without mocking react-query's timer internals.
 *
 * Vertex results are otherwise terminal data (no refetch interval), EXCEPT:
 *  - while a row is `pendingEventSync: true`. That row's real status/timings haven't
 *    landed yet (BUG-QA-5 write-convergence lag between the payload writer and svc's
 *    run-events consumer), so polling continues until every row has converged;
 *  - while there are no rows, or a step without an end: svc may still be writing them,
 *    a moment after the run has ended. An old run has none, and an interrupted one
 *    keeps such a step, so this is given up after `MAX_UNFINISHED_FETCHES`.
 * `undefined` (not yet loaded) has nothing to poll for yet.
 */
export function vertexResultsRefetchInterval(
  rows: readonly FlowRunVertexResultRow[] | undefined,
  fetches: number,
): number | false {
  if (!rows) return false;
  if (rows.some((r) => r.pendingEventSync === true)) return PENDING_EVENT_SYNC_POLL_MS;
  const unfinished = rows.length === 0 || rows.some((r) => !isTerminalVertexResultStatus(r.status));
  return unfinished && fetches < MAX_UNFINISHED_FETCHES ? PENDING_EVENT_SYNC_POLL_MS : false;
}

interface VertexResultsAnswer {
  rows: FlowRunVertexResultRow[];
  /** svc sends a limited number of rows (5000), the first ones. */
  capped: boolean;
}
const rowsOf = (answer: VertexResultsAnswer) => answer.rows;
const isCapped = (answer: VertexResultsAnswer) => answer.capped;

const vertexResultsQuery = (orgId: string, flowRunId: string, live = false) => ({
  queryKey: [...vertexResultsQueryKey(orgId, flowRunId), ...(live ? ['live'] : [])],
  queryFn: async (): Promise<VertexResultsAnswer> => {
    const res = await client.get<FlowRunVertexResultRow[]>(
      `/organizations/${orgId}/runs/${flowRunId}/vertex-results`,
    );
    return { rows: res.data, capped: res.headers?.['x-results-truncated'] === 'true' };
  },
  staleTime: live ? 0 : Infinity,
});

/**
 * Fetches the terminal per-vertex results for a completed run.
 * Returns an empty array when the run pre-dates the persistence consumer
 * (older runs have no rows). Callers should check `data.length === 0` + run
 * terminal status to show the "older run" truncation banner.
 *
 * Pass `enabled: false` to defer fetching until the run is terminal.
 *
 * See `vertexResultsRefetchInterval` for the polling policy.
 */
export function useVertexResults(
  orgId: string,
  flowRunId: string,
  options?: UseVertexResultsOptions,
): UseQueryResult<FlowRunVertexResultRow[], Error> {
  return useQuery({
    ...vertexResultsQuery(orgId, flowRunId, options?.live),
    select: rowsOf,
    enabled: Boolean(orgId && flowRunId) && (options?.enabled ?? true),
    refetchInterval: options?.refetchInterval ?? ((query) => vertexResultsRefetchInterval(query.state.data?.rows, query.state.dataUpdateCount)),
  });
}

/** Whether the run has more results than those of `useVertexResults`, which asks for them (web-064-04). */
export function useAreVertexResultsCapped(orgId: string, flowRunId: string): boolean {
  return useQuery({ ...vertexResultsQuery(orgId, flowRunId), select: isCapped, enabled: false }).data ?? false;
}
