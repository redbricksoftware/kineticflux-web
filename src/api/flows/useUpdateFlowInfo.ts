import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowQueryKey } from './useFlow';
import { flowsQueryKey } from './useListFlows';

export interface UpdateFlowInfoArgs {
  name: string;
  description: string | null;
  icon?: string;
  gradient?: string;
}

export function useUpdateFlowInfo(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation<Flow, AxiosError<unknown>, UpdateFlowInfoArgs>({
    onError: shownByCaller,
    mutationFn: async (body) => {
      const res = await client.patch<Flow>(
        `/organizations/${orgId}/flows/${flowId}`,
        body,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
    },
  });
}
