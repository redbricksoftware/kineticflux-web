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
  // BUG-QA-1/A2: apply only SETTLED server data. The unguarded version replaced
  // the store's messages wholesale the moment the mount-time GET resolved —
  // and svc auto-creates an EMPTY conversation, so a turn that started before
  // the GET came back (the start_flow_build seed drain, or any fast typist) had
  // its locally-appended message wiped and the panel went blank; the in-flight
  // consume() closure then no-op'd every subsequent update because the message
  // id it held no longer existed in the store.
  //
  // Same three guards OrgAssistPage already carries (OrgAssistPage.tsx):
  //   1. skip while a fetch is in flight, so a stale cached value can't flash in;
  //   2. never clobber an in-flight stream;
  //   3. never SHRINK the in-memory view — the store is fed live by SSE and can
  //      legitimately be ahead of a lagging fetch. Guard 3 also covers
  //      `conversationId === null`, which is the panel's own starting state:
  //      the first turn appends messages locally before any id is known, so
  //      keying purely on a matching id would leave that exact case unguarded
  //      once the stream ends (setConversation is the only writer of the id).
  useEffect(() => {
    if (!q.isSuccess || q.isFetching || !q.data) return;
    const st = useAssistantStore.getState();
    if (st.streaming) return;
    const sameConversation = st.conversationId === q.data.id || st.conversationId === null;
    if (sameConversation && st.messages.length > q.data.messages.length) return;
    setConversation(q.data.id, q.data.messages);
  }, [q.isSuccess, q.isFetching, q.data, setConversation]);
  return q;
}
