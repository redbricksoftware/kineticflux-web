import { useQuery } from '@tanstack/react-query';
import { getFlow } from '@/api/flows';

export const flowQueryKey = (orgId: string, flowId: string) => ['flow', orgId, flowId] as const;

export function useFlow(orgId: string, flowId: string) {
  return useQuery({
    queryKey: flowQueryKey(orgId, flowId),
    queryFn: () => getFlow(orgId, flowId),
    enabled: Boolean(orgId && flowId),
  });
}
