import { useQuery } from '@tanstack/react-query';
import { getFlowSampleSizes } from './index';
import type { CostEstimateSampleSizesDTO } from '@kineticflux/shared-dto/dist/cost/cost-estimate.dto';

export const flowSampleSizesQueryKey = (orgId: string, flowId: string) =>
  ['cost-estimate', 'sample-sizes', orgId, flowId] as const;

export function useFlowSampleSizes(orgId: string, flowId: string, enabled: boolean = true) {
  return useQuery<CostEstimateSampleSizesDTO>({
    queryKey: flowSampleSizesQueryKey(orgId, flowId),
    queryFn: async () => getFlowSampleSizes(orgId, flowId),
    enabled,
    staleTime: 60_000,
  });
}
