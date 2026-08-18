import { useQuery, type UseQueryResult, type UseQueryOptions } from '@tanstack/react-query';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { client } from '@/api/client';

export const vertexResultsQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId, 'vertex-results'] as const;

export interface UseVertexResultsOptions {
  /** When false, the query is skipped entirely. Defaults to true. */
  enabled?: boolean;
  /** Overrides the default pendingEventSync-based polling policy (see
   *  `vertexResultsRefetchInterval`). RES-WEB-3b: the canvas's REST resync
   *  fallback needs its own poll cadence (every few seconds while its SSE
   *  stream is down/unhealthy), independent of write-convergence lag. */
  refetchInterval?: UseQueryOptions<FlowRunVertexResultRow[], Error>['refetchInterval'];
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

/**
 * Pure interval decision for `useVertexResults`, extracted (same shape as
 * `runsRefetchInterval` in `runStatus.ts`) so the policy is unit-testable
 * without mocking react-query's timer internals.
 *
 * Vertex results are otherwise terminal data (no refetch interval) — EXCEPT
 * while a row is `pendingEventSync: true`. That row's real status/timings
 * haven't landed yet (BUG-QA-5 write-convergence lag between the payload
 * writer and svc's run-events consumer), so polling continues until every
 * row has converged, then stops on its own. `undefined` (not yet loaded)
 * behaves the same as "no pending rows" — nothing to poll for yet.
 */
export function vertexResultsRefetchInterval(
  rows: readonly FlowRunVertexResultRow[] | undefined,
): number | false {
  const stillSyncing = rows?.some((r) => r.pendingEventSync === true) ?? false;
  return stillSyncing ? PENDING_EVENT_SYNC_POLL_MS : false;
}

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
  const enabled = options?.enabled !== undefined ? options.enabled : true;
  return useQuery({
    queryKey: vertexResultsQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<FlowRunVertexResultRow[]> => {
      const res = await client.get<FlowRunVertexResultRow[]>(
        `/organizations/${orgId}/runs/${flowRunId}/vertex-results`,
      );
      return res.data;
    },
    enabled: Boolean(orgId && flowRunId) && enabled,
    staleTime: Infinity,
    refetchInterval: options?.refetchInterval ?? ((query) => vertexResultsRefetchInterval(query.state.data)),
  });
}
