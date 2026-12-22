import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { keepForCanvas, secretEntries } from '@/canvas/triggerSecretHandover';
import type { FlowWithTriggerSecrets } from './types';
import { flowsQueryKey } from './useListFlows';
import { orgFlowDriftSummaryQueryKey } from './useOrgFlowDriftSummary';

export function useDuplicateFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<FlowWithTriggerSecrets, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (flowId: string) => {
      const res = await client.post<FlowWithTriggerSecrets>(`/organizations/${orgId}/flows/${flowId}/duplicate`);
      return res.data;
    },
    onSuccess: (flow) => {
      keepForCanvas(flow.flowId, secretEntries(flow.triggerSecrets));
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: orgFlowDriftSummaryQueryKey(orgId) });
    },
  });
}
