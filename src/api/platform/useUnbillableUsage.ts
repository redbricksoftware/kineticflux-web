import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DroppedLlmUsageAggregateRowDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import { client } from '@/api/client';

export interface UnbillableUsageParams { from: string; to: string; orgId?: string }

export function useUnbillableUsage(p: UnbillableUsageParams): UseQueryResult<DroppedLlmUsageAggregateRowDTO[], Error> {
  return useQuery({
    queryKey: ['platform', 'dropped-usage', p.from, p.to, p.orgId ?? 'all'] as const,
    queryFn: async (): Promise<DroppedLlmUsageAggregateRowDTO[]> => {
      const res = await client.get<DroppedLlmUsageAggregateRowDTO[]>('/admin/metering/dropped-usage', {
        params: { from: p.from, to: p.to, ...(p.orgId ? { orgId: p.orgId } : {}) },
      });
      return res.data;
    },
    staleTime: 30_000,
  });
}
