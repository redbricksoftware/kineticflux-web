import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UpdateConnectorInstanceDTO } from '@kineticflux/shared-dto/dist/connectors/connectorInstance.dto';
import { updateConnectorInstanceForVendor } from '@/api/connectors';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';

export function useUpdateConnectorInstanceForVendor(
  orgId: string,
  vendor: string,
  instanceId: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdateConnectorInstanceDTO) =>
      updateConnectorInstanceForVendor(orgId, vendor, instanceId, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
