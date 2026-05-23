import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { UsageBreakdownResponseDTO } from '@kineticflux/shared-dto/dist/cost/usageBreakdown.dto';

export type BreakdownByAlias = 'vendor' | 'model' | 'flow';

export function useUsageBreakdown(orgId: string, from: string, to: string, by: BreakdownByAlias, enabled = true) {
  return useQuery<UsageBreakdownResponseDTO>({
    queryKey: ['cost', 'breakdown', orgId, from, to, by],
    enabled,
    queryFn: async () => {
      const res = await client.get<UsageBreakdownResponseDTO>(
        `/organizations/${orgId}/token-svc/usage/breakdown`,
        { params: { from, to, by } },
      );
      return res.data;
    },
  });
}
