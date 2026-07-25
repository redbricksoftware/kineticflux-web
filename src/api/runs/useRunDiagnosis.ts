import { useQuery, type UseQueryResult, type UseQueryOptions } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { RunDiagnosisResponseDTO } from '@kineticflux/shared-dto/flow-diagnosis/flowDiagnosis.dto';
import { client } from '@/api/client';
import { httpStatusOf } from '@/lib/httpError';

export const runDiagnosisQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId, 'diagnosis'] as const;

export interface UseRunDiagnosisOptions {
  enabled?: boolean;
  /**
   * Same shape as `UseRunOptions.refetchInterval` (`useRun.ts`) — pass a
   * function of the current query state to poll while a diagnosis is still
   * being generated (AUTODIAG Task 7 review, Finding 2).
   */
  refetchInterval?: UseQueryOptions<
    RunDiagnosisResponseDTO | null,
    AxiosError<unknown>
  >['refetchInterval'];
}

/**
 * Fetches the diagnosis for a flow run — the run's own diagnosis if one
 * exists (`relation: 'OWN'`), otherwise the flow's most recent COMPLETED
 * diagnosis as a fallback (`relation: 'LATEST_FOR_FLOW'`). svc 404s when
 * neither exists; mapped to `null` data here (not a query error) so callers
 * (DiagnosisPanel) can render "no diagnosis" without a separate error
 * branch — same 404-as-null idiom as `useOrgBudgetConfigForOrg`
 * (src/api/budget/index.ts).
 */
export function useRunDiagnosis(
  orgId: string,
  flowRunId: string,
  opts?: UseRunDiagnosisOptions,
): UseQueryResult<RunDiagnosisResponseDTO | null, AxiosError<unknown>> {
  return useQuery({
    queryKey: runDiagnosisQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<RunDiagnosisResponseDTO | null> => {
      try {
        const res = await client.get<RunDiagnosisResponseDTO>(
          `/organizations/${orgId}/runs/${flowRunId}/diagnosis`,
        );
        return res.data;
      } catch (err) {
        if (httpStatusOf(err) === 404) return null;
        throw err;
      }
    },
    enabled: (opts?.enabled ?? true) && Boolean(orgId && flowRunId),
    staleTime: 30_000,
    refetchInterval: opts?.refetchInterval,
  });
}
