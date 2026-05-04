import { useQuery } from '@tanstack/react-query';
import type { FlowRowDTO } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { client } from '@/api/client';

export const flowsQueryKey = (orgId: string) => ['flows', orgId] as const;

export function useListFlows(orgId: string) {
  return useQuery({
    queryKey: flowsQueryKey(orgId),
    queryFn: async (): Promise<FlowRowDTO[]> => {
      const res = await client.get<FlowRowDTO[]>(`/organizations/${orgId}/flows`);
      return res.data;
    },
    enabled: Boolean(orgId),
  });
}
