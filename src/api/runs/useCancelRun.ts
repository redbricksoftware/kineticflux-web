import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

interface CancelRunResponse {
  flowRunId: string;
  status: RunStatusENUM;
}

export function useCancelRun(orgId: string) {
  const qc = useQueryClient();
  return useMutation<CancelRunResponse, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (flowRunId: string) => {
      const res = await client.post<CancelRunResponse>(
        `/organizations/${orgId}/runs/${flowRunId}/cancel`,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['runs', orgId] });
    },
  });
}
