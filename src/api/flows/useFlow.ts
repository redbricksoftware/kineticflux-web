import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateFlowDTO } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { getFlow, patchFlow } from '@/api/flows';

export const flowQueryKey = (orgId: string, flowId: string) => ['flow', orgId, flowId] as const;

export function useFlow(orgId: string, flowId: string) {
  return useQuery({
    queryKey: flowQueryKey(orgId, flowId),
    queryFn: () => getFlow(orgId, flowId),
    enabled: Boolean(orgId && flowId),
  });
}

export function usePatchFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdateFlowDTO) => patchFlow(orgId, flowId, patch),
    onSuccess: (data) => qc.setQueryData(flowQueryKey(orgId, flowId), data),
  });
}
