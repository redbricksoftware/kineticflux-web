import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getFlow } from '@/api/flows';
import { shouldRetryQuery } from '@/api/queryClient';
import { httpStatusOf } from '@/lib/httpError';

export const flowQueryKey = (orgId: string, flowId: string) => ['flow', orgId, flowId] as const;

export function useFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const defaultRetry = qc.getDefaultOptions().queries?.retry;
  return useQuery({
    queryKey: flowQueryKey(orgId, flowId),
    queryFn: () => getFlow(orgId, flowId),
    enabled: Boolean(orgId && flowId),
    retry:
      defaultRetry === false
        ? false
        : (failureCount, error) => {
            const status = httpStatusOf(error);
            if (status === 403 || status === 404) return false;
            return shouldRetryQuery(failureCount, error);
          },
  });
}
