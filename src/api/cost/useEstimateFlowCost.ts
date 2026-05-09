import { useState, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { estimateFlowCost } from './index';
import type {
  CostEstimateRequestDTO,
  CostEstimateResponseDTO,
} from '@kineticflux/shared-dto/dist/cost/cost-estimate.dto';

export interface EstimateArgs {
  orgId: string;
  flowId: string;
  body: CostEstimateRequestDTO;
}

interface MissingSampleErrorBody {
  missingSampleVertexIds?: string[];
}

export function useEstimateFlowCost() {
  const [missingSampleVertexIds, setMissing] = useState<string[]>([]);

  const mutation = useMutation<
    CostEstimateResponseDTO,
    AxiosError<MissingSampleErrorBody>,
    EstimateArgs
  >({
    mutationFn: async ({ orgId, flowId, body }) => estimateFlowCost(orgId, flowId, body),
    onMutate: () => {
      setMissing([]);
    },
    onError: (err) => {
      if (err.response?.status === 422) {
        const ids = err.response.data?.missingSampleVertexIds;
        setMissing(Array.isArray(ids) ? ids : []);
      }
    },
  });

  return useMemo(
    () => ({
      mutate: mutation.mutate,
      mutateAsync: mutation.mutateAsync,
      data: mutation.data,
      error: mutation.error,
      isPending: mutation.isPending,
      missingSampleVertexIds,
    }),
    [mutation.mutate, mutation.mutateAsync, mutation.data, mutation.error, mutation.isPending, missingSampleVertexIds],
  );
}
