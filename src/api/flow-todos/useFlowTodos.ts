import { useQuery } from '@tanstack/react-query';
import { getFlowTodos } from '@/api/flow-todos';

export const flowTodosQueryKey = (orgId: string, flowId: string) => ['flow-todos', orgId, flowId] as const;

export function useFlowTodos(orgId: string, flowId: string) {
  return useQuery({
    queryKey: flowTodosQueryKey(orgId, flowId),
    queryFn: () => getFlowTodos(orgId, flowId),
    enabled: Boolean(orgId && flowId),
  });
}
