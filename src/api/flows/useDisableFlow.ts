import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowsQueryKey } from './useListFlows';
import { flowQueryKey } from './useFlow';

export function useDisableFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation<Flow, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (flowId: string) => {
      const res = await client.post<Flow>(
        `/organizations/${orgId}/flows/${flowId}/disable`,
      );
      return res.data;
    },
    onSuccess: (_data, flowId) => {
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
    },
  });
}
