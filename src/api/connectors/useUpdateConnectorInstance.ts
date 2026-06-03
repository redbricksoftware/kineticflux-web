import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UpdateConnectorInstanceDTO } from './index';
import { updateConnectorInstance } from './index';
import { connectorInstancesQueryKey } from './useConnectorInstances';

export function useUpdateConnectorInstance(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      connectorInstanceId,
      body,
    }: {
      connectorInstanceId: string;
      body: UpdateConnectorInstanceDTO;
    }) => updateConnectorInstance(orgId, connectorInstanceId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
