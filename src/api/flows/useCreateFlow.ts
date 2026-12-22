import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { CreateFlowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { keepForCanvas, takeSecrets } from '@/canvas/triggerSecretHandover';
import type { FlowWithTriggerSecrets } from './types';
import { flowsQueryKey } from './useListFlows';

export function useCreateFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<Omit<FlowWithTriggerSecrets, 'triggerSecrets'>, AxiosError<unknown>, CreateFlowDTO>({
    onError: shownByCaller,
    mutationFn: async (dto: CreateFlowDTO) => {
      const res = await client.post<FlowWithTriggerSecrets>(`/organizations/${orgId}/flows`, dto);
      return takeSecrets(res.data, (entries) => keepForCanvas(res.data.flowId, entries));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
    },
  });
}
