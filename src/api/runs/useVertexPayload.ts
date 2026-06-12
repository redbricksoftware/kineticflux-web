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
  iterationIndex?: number;
  enabled: boolean;
}

export function useVertexPayload(params: Params): UseQueryResult<VertexPayloadResponse, Error> {
  const { orgId, flowRunId, vertexId, iterationIndex = 0, enabled } = params;
  return useQuery({
    queryKey: ['runs', orgId, flowRunId, 'vertex-results', vertexId, 'payload', iterationIndex],
    queryFn: async () => {
      const res = await client.get<VertexPayloadResponse>(
        `/organizations/${orgId}/runs/${flowRunId}/vertex-results/${vertexId}/payload`,
        { params: { iterationIndex } },
      );
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowRunId && vertexId),
    // web-07-F6: staleTime:Infinity prevented purged payloads from ever
    // refetching. Use a 5-minute window so long-lived tabs eventually reflect
    // server-side retention/purge, while still avoiding per-keystroke fetches.
    staleTime: 5 * 60 * 1000,
  });
}
