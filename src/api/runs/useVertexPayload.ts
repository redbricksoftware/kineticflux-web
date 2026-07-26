import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface VertexPayloadResponse {
  inputPayload: Record<string, unknown> | null;
  outputPayload: Record<string, unknown> | null;
  payloadPurgedAt: string | null;
}

interface Params {
  orgId: string;
  flowRunId: string | null;
  vertexId: string | null;
  /**
   * `null`/`undefined` for non-loop vertices — the query param is OMITTED
   * entirely (VERTEXFIX Task 6: svc's read path now treats an explicit
   * `?iterationIndex=0` as loop-iteration-0, which 404s for a vertex that
   * only has a NULL-keyed row). A number selects a specific loop iteration.
   */
  iterationIndex?: number | null;
  /**
   * The R2 upsert-key discriminator, e.g. `'2.0.7'`. Send it whenever the row
   * has one: it is the ONLY way to address a single iteration of a NESTED loop,
   * where several rows share an `iterationIndex`. Omitted when null/undefined,
   * in which case svc falls back to the `iterationIndex` predicate — the
   * pre-R2 behavior, which stays correct for flat loops and non-loop vertices.
   */
  loopIterationPath?: string | null;
  enabled: boolean;
}

export function useVertexPayload(params: Params): UseQueryResult<VertexPayloadResponse, Error> {
  const { orgId, flowRunId, vertexId, iterationIndex, loopIterationPath, enabled } = params;
  const hasIteration = typeof iterationIndex === 'number';
  const hasPath = typeof loopIterationPath === 'string' && loopIterationPath.length > 0;
  return useQuery({
    // The path is part of the key: two nested iterations share an
    // iterationIndex, so keying on the index alone would serve one iteration's
    // cached payload for another.
    queryKey: [
      'runs',
      orgId,
      flowRunId,
      'vertex-results',
      vertexId,
      'payload',
      iterationIndex ?? null,
      loopIterationPath ?? null,
    ],
    queryFn: async () => {
      const url = `/organizations/${orgId}/runs/${flowRunId}/vertex-results/${vertexId}/payload`;
      const query: Record<string, string | number> = {};
      if (hasIteration) query.iterationIndex = iterationIndex;
      if (hasPath) query.loopIterationPath = loopIterationPath;
      const res =
        Object.keys(query).length > 0
          ? await client.get<VertexPayloadResponse>(url, { params: query })
          : await client.get<VertexPayloadResponse>(url);
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowRunId && vertexId),
    // web-07-F6: staleTime:Infinity prevented purged payloads from ever
    // refetching. Use a 5-minute window so long-lived tabs eventually reflect
    // server-side retention/purge, while still avoiding per-keystroke fetches.
    staleTime: 5 * 60 * 1000,
  });
}
