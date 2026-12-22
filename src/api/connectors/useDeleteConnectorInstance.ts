import { useMutation, useQueryClient } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import { deleteConnectorInstance } from './index';
import { connectorInstancesQueryKey } from './useConnectorInstances';

export interface DeleteConnectorInstanceVars {
  connectorInstanceId: string;
  force?: boolean;
}

export function useDeleteConnectorInstance(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ connectorInstanceId, force }: DeleteConnectorInstanceVars) =>
      deleteConnectorInstance(orgId, connectorInstanceId, { force }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
