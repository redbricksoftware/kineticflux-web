import { useQuery } from '@tanstack/react-query';
import { listAgents } from './index';

export const agentsQueryKey = (orgId: string) => ['agents', orgId] as const;

export function useAgents(orgId: string) {
  return useQuery({
    queryKey: agentsQueryKey(orgId),
    queryFn: () => listAgents(orgId),
    enabled: Boolean(orgId),
    refetchInterval: 30_000,
    staleTime: 30_000,
  });
}
