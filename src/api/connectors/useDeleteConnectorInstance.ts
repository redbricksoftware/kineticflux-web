import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteConnectorInstance } from './index';
import { connectorInstancesQueryKey } from './useConnectorInstances';

export interface DeleteConnectorInstanceVars {
  connectorInstanceId: string;
  force?: boolean;
}

export function useDeleteConnectorInstance(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ connectorInstanceId, force }: DeleteConnectorInstanceVars) =>
      deleteConnectorInstance(orgId, connectorInstanceId, { force }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
