import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { FlowDiagnosis } from '@kineticflux/shared-dto/flow-diagnosis/flowDiagnosis.entity';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { client } from '@/api/client';

export const flowDiagnosesQueryKey = (orgId: string, flowId: string, limit?: number) =>
  ['flows', orgId, flowId, 'diagnoses', limit ?? null] as const;

export interface UseFlowDiagnosesOptions {
  /** svc clamps to 1-50 (default 10) and never rejects an out-of-range value. */
  limit?: number;
  enabled?: boolean;
  /** A run that failed: svc diagnoses it a while after its end, so the list is asked again for some minutes. */
  awaitedFor?: { flowRunId: string; finishedAt?: Date | string | null };
}

const AWAIT_EVERY_MS = 5_000;
const AWAIT_FOR_MS = 3 * 60_000;

/** When to ask again: not once the run's diagnosis is final, nor long after the run (there may be none). */
export function diagnosesRefetchInterval(
  diagnoses: FlowDiagnosis[] | undefined,
  run: UseFlowDiagnosesOptions['awaitedFor'],
  now = Date.now(),
): number | false {
  if (!run?.finishedAt || now - new Date(run.finishedAt).getTime() > AWAIT_FOR_MS) return false;
  const status = diagnoses?.find((d) => d.flowRunId === run.flowRunId)?.status;
  const final = status === FlowDiagnosisStatusENUM.COMPLETED || status === FlowDiagnosisStatusENUM.FAILED;
  return final ? false : AWAIT_EVERY_MS;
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
  const { limit, enabled = true, awaitedFor } = opts ?? {};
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
    refetchInterval: (query) => diagnosesRefetchInterval(query.state.data, awaitedFor),
  });
}
