/**
 * Convenience hook for patching a flow's metadata fields (including
 * flowFailureContact). Wraps usePatchFlow with a stable interface that
 * matches the plan's useUpdateFlow naming convention.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { UpdateFlowDTO, Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { client } from '@/api/client';
import { flowQueryKey } from './useFlow';
import { flowsQueryKey } from './useListFlows';

export function useUpdateFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation<Flow, AxiosError<unknown>, UpdateFlowDTO>({
    mutationFn: async (body) => {
      const res = await client.patch<Flow>(
        `/organizations/${orgId}/flows/${flowId}`,
        body,
      );
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(flowQueryKey(orgId, flowId), data);
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
    },
  });
}
