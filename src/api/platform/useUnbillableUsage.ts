import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DroppedLlmUsageAggregateRowDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import { client } from '@/api/client';

export type DroppedUsageSource = 'RUNNER_DROP' | 'TOKEN_SVC_REJECT';
export interface UnbillableUsageParams { from: string; to: string; orgId?: string; source?: DroppedUsageSource }

export function useUnbillableUsage(p: UnbillableUsageParams): UseQueryResult<DroppedLlmUsageAggregateRowDTO[], Error> {
  return useQuery({
    queryKey: ['platform', 'dropped-usage', p.from, p.to, p.orgId ?? 'all', p.source ?? 'all'] as const,
    queryFn: async (): Promise<DroppedLlmUsageAggregateRowDTO[]> => {
      const res = await client.get<DroppedLlmUsageAggregateRowDTO[]>('/admin/metering/dropped-usage', {
        params: { from: p.from, to: p.to, ...(p.orgId ? { orgId: p.orgId } : {}), ...(p.source ? { source: p.source } : {}) },
      });
      return res.data;
    },
    staleTime: 30_000,
  });
}
