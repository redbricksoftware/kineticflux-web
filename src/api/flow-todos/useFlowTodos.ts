import { useQuery } from '@tanstack/react-query';
import { getFlowTodos } from '@/api/flow-todos';

export const flowTodosQueryKey = (orgId: string, flowId: string) => ['flow-todos', orgId, flowId] as const;

export function useFlowTodos(orgId: string, flowId: string) {
  return useQuery({
    queryKey: flowTodosQueryKey(orgId, flowId),
    queryFn: () => getFlowTodos(orgId, flowId),
    enabled: Boolean(orgId && flowId),
    // Shared, multi-editor list (any collaborator's edits show up here) — refresh
    // on focus so a stale list left open in a background tab catches up, same as
    // usePendingConsents/the dashboard queries. Overrides queryClient's SSE-paired
    // default of false; this list has no live stream backing it.
    refetchOnWindowFocus: true,
  });
}
