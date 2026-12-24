import { useQuery } from '@tanstack/react-query';
import type { LastRunVertexOutputDTO } from '@kineticflux/shared-dto/runs/last-run-vertex-output.dto';
import { client } from '@/api/client';
import type { WithNotKept } from './outputNotKept';

interface Params {
  orgId: string;
  flowId: string;
  vertexId: string;
}

/** Asks svc only through `refetch`, and then always: what the last run was may have changed since the last time. */
export function useLastRunOutput({ orgId, flowId, vertexId }: Params) {
  return useQuery({
    queryKey: ['last-run-output', orgId, flowId, vertexId],
    queryFn: async (): Promise<LastRunVertexOutputDTO & WithNotKept> => {
      const res = await client.get<LastRunVertexOutputDTO & WithNotKept>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/vertices/${encodeURIComponent(vertexId)}/last-run-output`,
      );
      return res.data;
    },
    enabled: false,
  });
}
