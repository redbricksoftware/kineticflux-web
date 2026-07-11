import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { DroppedLlmUsageRecordDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import { client } from '@/api/client';

export const droppedUsageQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId, 'dropped-usage'] as const;

export function useDroppedUsage(
  orgId: string, flowRunId: string, options?: { enabled?: boolean },
): UseQueryResult<DroppedLlmUsageRecordDTO[], Error> {
  const enabled = options?.enabled ?? true;
  return useQuery({
    queryKey: droppedUsageQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<DroppedLlmUsageRecordDTO[]> => {
      const res = await client.get<DroppedLlmUsageRecordDTO[]>(`/organizations/${orgId}/runs/${flowRunId}/dropped-usage`);
      return res.data;
    },
    enabled: Boolean(orgId && flowRunId) && enabled,
    staleTime: Infinity,
  });
}
