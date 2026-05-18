import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { flowsQueryKey } from './useListFlows';
import { flowQueryKey } from './useFlow';

export function useDeleteFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>>({
    mutationFn: async () => {
      await client.delete(`/organizations/${orgId}/flows/${flowId}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
    },
  });
}
