import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { RunStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { client } from '@/api/client';

interface CancelRunResponse {
  flowRunId: string;
  status: RunStatusENUM;
}

export function useCancelRun(orgId: string) {
  const qc = useQueryClient();
  return useMutation<CancelRunResponse, AxiosError<unknown>, string>({
    mutationFn: async (flowRunId: string) => {
      const res = await client.post<CancelRunResponse>(
        `/organizations/${orgId}/runs/${flowRunId}/cancel`,
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['runs', orgId] });
    },
  });
}
