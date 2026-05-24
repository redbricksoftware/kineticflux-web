import { useQuery } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { client } from '@/api/client';

interface Params {
  orgId: string;
  flowId: string;
  status?: string;
  limit?: number;
  offset?: number;
  enabled?: boolean;
}

export function useFlowRuns({
  orgId,
  flowId,
  status,
  limit = 50,
  offset = 0,
  enabled = true,
}: Params) {
  return useQuery({
    queryKey: ['runs', orgId, 'flow', flowId, status, limit, offset],
    queryFn: async (): Promise<FlowRun[]> => {
      const params: Record<string, string | number> = { flowId, limit, offset };
      if (status) params.status = status;
      const res = await client.get<FlowRun[]>(`/organizations/${orgId}/runs`, { params });
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowId),
    refetchInterval: 15_000,
  });
}
