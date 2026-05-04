import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { client } from '@/api/client';
import { flowsQueryKey } from './useListFlows';

export function useDisableFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<Flow, AxiosError<unknown>, string>({
    mutationFn: async (flowId: string) => {
      const res = await client.post<Flow>(
        `/organizations/${orgId}/flows/${flowId}/disable`,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
    },
  });
}
