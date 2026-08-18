import { useQuery, type UseQueryResult, type UseQueryOptions } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { client } from '@/api/client';

export const runQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId] as const;

export interface UseRunOptions {
  refetchInterval?: UseQueryOptions<FlowRun, AxiosError<unknown>>['refetchInterval'];
  /** When false, the query is skipped entirely regardless of orgId/flowRunId.
   *  Defaults to true. RES-WEB-3b: lets a caller (e.g. the canvas's REST
   *  resync fallback) gate the query on more than "ids present" — it must
   *  also stay off while its own SSE stream is healthy. */
  enabled?: boolean;
}

/**
 * Fetches a single FlowRun by ID.
 * Pass `refetchInterval` to poll while the run is non-terminal.
 */
export function useRun(
  orgId: string,
  flowRunId: string,
  options?: UseRunOptions,
): UseQueryResult<FlowRun, AxiosError<unknown>> {
  return useQuery({
    queryKey: runQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<FlowRun> => {
      const res = await client.get<FlowRun>(
        `/organizations/${orgId}/runs/${flowRunId}`,
      );
      return res.data;
    },
    enabled: Boolean(orgId && flowRunId) && (options?.enabled ?? true),
    staleTime: 30_000,
    refetchInterval: options?.refetchInterval,
  });
}
