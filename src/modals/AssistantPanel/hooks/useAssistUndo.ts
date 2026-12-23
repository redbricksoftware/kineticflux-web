import { useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchUndoAvailability, postUndo } from '../../../api/assist';
import { flowQueryKey } from '../../../api/flows/useFlow';
import { useAssistantStore } from '../../../stores/assistantStore';

/** The code with which svc refused an undo. */
export function undoRefusalOf(err: unknown): string | undefined {
  return (err as { response?: { data?: { code?: string } } } | null)?.response?.data?.code;
}

/**
 * Loads undo availability for the active conversation and exposes a guarded
 * performUndo. Availability is server-authoritative (hash-checked); the POST
 * re-checks and 409s if the draft changed since, so a briefly-stale button is
 * always safe. On success the canvas refreshes the same way flow mutations do.
 */
export function useAssistUndo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const setLatestFlowSnapshot = useAssistantStore((s) => s.setLatestFlowSnapshot);

  const q = useQuery({
    queryKey: ['assist-undo', orgId, flowId],
    queryFn: () => fetchUndoAvailability(orgId, flowId),
    staleTime: 0,
  });

  const m = useMutation({
    mutationFn: () => postUndo(orgId, flowId),
    onSuccess: (res) => {
      setLatestFlowSnapshot(res.revertedGraph);
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      void qc.invalidateQueries({ queryKey: ['assist-undo', orgId, flowId] });
    },
    // 409 (undo_conflict / no_undo): refetch availability so the button hides;
    // the caller surfaces the conflict toast. While the assistant is still working
    // nothing was undone, and the user can try again: the button stays.
    onError: (err) => {
      if (undoRefusalOf(err) === 'turn_in_progress') return;
      void qc.invalidateQueries({ queryKey: ['assist-undo', orgId, flowId] });
    },
  });

  const performUndo = useCallback(() => m.mutateAsync(), [m]);

  return {
    available: q.data?.available ?? false,
    messageId: q.data?.messageId,
    preGraph: q.data?.preGraph,
    currentGraph: q.data?.currentGraph,
    performUndo,
    isUndoing: m.isPending,
  };
}
