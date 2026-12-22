import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowsQueryKey } from './useListFlows';
import { orgFlowDriftSummaryQueryKey } from './useOrgFlowDriftSummary';

export function useDuplicateFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<Flow, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (flowId: string) => {
      const res = await client.post<Flow>(`/organizations/${orgId}/flows/${flowId}/duplicate`);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: orgFlowDriftSummaryQueryKey(orgId) });
    },
  });
}
