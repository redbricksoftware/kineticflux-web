import { useQuery } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { client } from '@/api/client';

export const runsQueryKey = (orgId: string, limit?: number) =>
  ['runs', orgId, limit] as const;

export function useListRuns(orgId: string, limit = 50) {
  return useQuery({
    queryKey: runsQueryKey(orgId, limit),
    queryFn: async (): Promise<FlowRun[]> => {
      const res = await client.get<FlowRun[]>(`/organizations/${orgId}/runs`, {
        params: { limit },
      });
      return res.data;
    },
    enabled: Boolean(orgId),
    refetchInterval: 15_000,
  });
}
