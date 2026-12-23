import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { keepForCanvas, takeSecrets } from '@/canvas/triggerSecretHandover';
import type { FlowWithTriggerSecrets } from './types';
import { flowsQueryKey } from './useListFlows';
import { orgFlowDriftSummaryQueryKey } from './useOrgFlowDriftSummary';

export function useDuplicateFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<Omit<FlowWithTriggerSecrets, 'triggerSecrets'>, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (flowId: string) => {
      const res = await client.post<FlowWithTriggerSecrets>(`/organizations/${orgId}/flows/${flowId}/duplicate`);
      return takeSecrets(res.data, (entries) => keepForCanvas(res.data.flowId, entries));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: orgFlowDriftSummaryQueryKey(orgId) });
    },
  });
}
