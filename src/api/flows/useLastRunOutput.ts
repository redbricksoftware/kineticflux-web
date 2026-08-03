import { useQuery } from '@tanstack/react-query';
import type { LastRunVertexOutputDTO } from '@kineticflux/shared-dto/runs/last-run-vertex-output.dto';
import { client } from '@/api/client';

interface Params {
  orgId: string;
  flowId: string;
  vertexId: string;
  enabled?: boolean;
}

export function useLastRunOutput({ orgId, flowId, vertexId, enabled = false }: Params) {
  return useQuery({
    queryKey: ['last-run-output', orgId, flowId, vertexId],
    queryFn: async (): Promise<LastRunVertexOutputDTO> => {
      const res = await client.get<LastRunVertexOutputDTO>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/vertices/${encodeURIComponent(vertexId)}/last-run-output`,
      );
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowId && vertexId),
    staleTime: Infinity,
  });
}
