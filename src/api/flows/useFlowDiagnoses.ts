import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { FlowDiagnosis } from '@kineticflux/shared-dto/flow-diagnosis/flowDiagnosis.entity';
import { client } from '@/api/client';

export const flowDiagnosesQueryKey = (orgId: string, flowId: string, limit?: number) =>
  ['flows', orgId, flowId, 'diagnoses', limit ?? null] as const;

export interface UseFlowDiagnosesOptions {
  /** svc clamps to 1-50 (default 10) and never rejects an out-of-range value. */
  limit?: number;
  enabled?: boolean;
}

/**
 * Lists a flow's recent diagnoses, newest first (any status) — used by the
 * canvas "recommend a fix" banner (AUTODIAG Task 8) to find the most recent
 * COMPLETED diagnosis for the flow currently open in the editor.
 */
export function useFlowDiagnoses(
  orgId: string,
  flowId: string,
  opts?: UseFlowDiagnosesOptions,
): UseQueryResult<FlowDiagnosis[], AxiosError<unknown>> {
  const { limit, enabled = true } = opts ?? {};
  return useQuery({
    queryKey: flowDiagnosesQueryKey(orgId, flowId, limit),
    queryFn: async (): Promise<FlowDiagnosis[]> => {
      const res = await client.get<FlowDiagnosis[]>(
        `/organizations/${orgId}/flows/${flowId}/diagnoses`,
        limit === undefined ? undefined : { params: { limit } },
      );
      return res.data;
    },
    enabled: enabled && Boolean(orgId && flowId),
    staleTime: 30_000,
  });
}
