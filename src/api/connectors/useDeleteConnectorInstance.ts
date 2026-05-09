import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteConnectorInstance } from './index';
import { connectorInstancesQueryKey } from './useConnectorInstances';

export function useDeleteConnectorInstance(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (connectorInstanceId: string) =>
      deleteConnectorInstance(orgId, connectorInstanceId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
