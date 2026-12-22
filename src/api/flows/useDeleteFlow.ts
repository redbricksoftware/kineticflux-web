import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowsQueryKey } from './useListFlows';

export function useDeleteFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>>({
    onError: shownByCaller,
    mutationFn: async () => {
      await client.delete(`/organizations/${orgId}/flows/${flowId}`);
    },
    onSuccess: () => {
      // Invalidate the list so wherever the user lands shows fresh data.
      // Intentionally skip the per-flow detail key: SettingsTab navigates
      // away from the canvas immediately after this mutation resolves, and
      // touching the detail cache while the canvas is still mounted forces
      // a refetch that hits a guaranteed 404 (the flow is, by definition,
      // gone). React Query will GC the orphan entry on unmount.
      void qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
    },
  });
}
