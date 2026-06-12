import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { CreateFlowDTO, Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';
import { flowsQueryKey } from './useListFlows';

export function useCreateFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<Flow, AxiosError<unknown>, CreateFlowDTO>({
    mutationFn: async (dto: CreateFlowDTO) => {
      const res = await client.post<Flow>(`/organizations/${orgId}/flows`, dto);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
    },
  });
}
