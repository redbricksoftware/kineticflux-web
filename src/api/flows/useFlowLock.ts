import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowQueryKey } from './useFlow';

export interface FlowLockResult {
  flowId: string;
  isLocked: boolean;
  lockedByUserId: string | null;
  lockedAt: string | null;
}

export function useLockFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async () => {
      const res = await client.post<FlowLockResult>(
        `/organizations/${orgId}/flows/${flowId}/lock`,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) }),
  });
}

export function useUnlockFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (opts: { force?: boolean } = {}) => {
      const res = await client.post<FlowLockResult>(
        `/organizations/${orgId}/flows/${flowId}/unlock`,
        opts.force ? { force: true } : {},
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) }),
  });
}
