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
  enabled: boolean;
}

export function useVertexPayload(params: Params): UseQueryResult<VertexPayloadResponse, Error> {
  const { orgId, flowRunId, vertexId, iterationIndex, enabled } = params;
  const hasIteration = typeof iterationIndex === 'number';
  return useQuery({
    queryKey: ['runs', orgId, flowRunId, 'vertex-results', vertexId, 'payload', iterationIndex ?? null],
    queryFn: async () => {
      const url = `/organizations/${orgId}/runs/${flowRunId}/vertex-results/${vertexId}/payload`;
      const res = hasIteration
        ? await client.get<VertexPayloadResponse>(url, { params: { iterationIndex } })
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
