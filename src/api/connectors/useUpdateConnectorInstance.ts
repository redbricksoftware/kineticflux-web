import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UpdateConnectorInstanceDTO } from './index';
import { updateConnectorInstance } from './index';
import { connectorInstancesQueryKey } from './useConnectorInstances';

const connectorInstanceQueryKey = (orgId: string, connectorInstanceId: string) =>
  ['connectors', 'instances', orgId, connectorInstanceId] as const;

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
    onSuccess: (_data, { connectorInstanceId }) => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
      void qc.invalidateQueries({
        queryKey: connectorInstanceQueryKey(orgId, connectorInstanceId),
      });
    },
  });
}
