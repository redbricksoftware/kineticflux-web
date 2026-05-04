import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchConversation } from '../../../api/assist';
import { useAssistantStore } from '../../../stores/assistantStore';

/**
 * Loads the per-flow assist conversation on mount and feeds the result into
 * `assistantStore.setConversation`. `staleTime: Infinity` because we own
 * subsequent updates via the SSE stream (see `useAssistStream`) — refetching
 * here would clobber in-flight stream state.
 */
export function useAssistConversation(orgId: string, flowId: string) {
  const setConversation = useAssistantStore((s) => s.setConversation);
  const q = useQuery({
    queryKey: ['assist-conversation', orgId, flowId],
    queryFn: () => fetchConversation(orgId, flowId),
    staleTime: Infinity,
  });
  useEffect(() => {
    if (q.data) setConversation(q.data.id, q.data.messages);
  }, [q.data, setConversation]);
  return q;
}
