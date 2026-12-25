import { useOrgQuery } from '@/api/lib/queryFactories';
import { listAgents } from './index';

export const agentsQueryKey = (orgId: string) => ['agents', orgId] as const;

export function useAgents(orgId: string) {
  return useOrgQuery(orgId, agentsQueryKey(orgId), () => listAgents(orgId), {
    refetchInterval: 30_000,
    staleTime: 30_000,
  });
}
