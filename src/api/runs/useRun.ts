import { useQuery, type UseQueryResult, type UseQueryOptions } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { client } from '@/api/client';

export const runQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId] as const;

export interface UseRunOptions {
  refetchInterval?: UseQueryOptions<FlowRun, AxiosError<unknown>>['refetchInterval'];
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
    enabled: Boolean(orgId && flowRunId),
    staleTime: 30_000,
    refetchInterval: options?.refetchInterval,
  });
}
