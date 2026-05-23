import { client } from '@/api/client';
import type {
  CostEstimateRequestDTO,
  CostEstimateResponseDTO,
  CostEstimateSampleSizesDTO,
} from '@kineticflux/shared-dto/dist/cost/cost-estimate.dto';

export async function estimateFlowCost(
  orgId: string,
  flowId: string,
  body: CostEstimateRequestDTO,
): Promise<CostEstimateResponseDTO> {
  const res = await client.post<CostEstimateResponseDTO>(
    `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/cost-estimate`,
    body,
  );
  return res.data;
}

export async function getFlowSampleSizes(
  orgId: string,
  flowId: string,
): Promise<CostEstimateSampleSizesDTO> {
  const res = await client.get<CostEstimateSampleSizesDTO>(
    `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/cost-estimate/sample-sizes`,
  );
  return res.data;
}

export type { CostEstimateRequestDTO, CostEstimateResponseDTO, CostEstimateSampleSizesDTO };

export { useDailyUsageRollups } from './useDailyUsageRollups';
export { useUsageBreakdown, type BreakdownByAlias } from './useUsageBreakdown';
export { useTopFlowsByCost } from './useTopFlowsByCost';
