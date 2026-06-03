import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { TopFlowsResponseDTO } from '@kineticflux/shared-dto/cost/topFlows.dto';

export function useTopFlowsByCost(orgId: string, from: string, to: string, limit: number, enabled = true) {
  return useQuery<TopFlowsResponseDTO>({
    queryKey: ['cost', 'topFlows', orgId, from, to, limit],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await client.get<TopFlowsResponseDTO>(
        `/organizations/${orgId}/token-svc/usage/top-flows`,
        { params: { from, to, limit } },
      );
      return res.data;
    },
  });
}
