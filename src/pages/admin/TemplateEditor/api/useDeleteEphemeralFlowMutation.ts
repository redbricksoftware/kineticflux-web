import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';

export function useDeleteEphemeralFlowMutation(orgId: string) {
  return useMutation<void, AxiosError<unknown>, string>({
    mutationFn: async (flowId: string): Promise<void> => {
      await client.delete(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/ephemeral`,
      );
    },
  });
}
