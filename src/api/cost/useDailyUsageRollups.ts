import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { DailyUsageRollupResponseDTO } from '@kineticflux/shared-dto/cost/usageRollup.dto';

export function useDailyUsageRollups(orgId: string, from: string, to: string, enabled = true) {
  return useQuery<DailyUsageRollupResponseDTO>({
    queryKey: ['cost', 'rollups', orgId, from, to],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await client.get<DailyUsageRollupResponseDTO>(
        `/organizations/${orgId}/token-svc/usage/rollups`,
        { params: { from, to } },
      );
      return res.data;
    },
  });
}
