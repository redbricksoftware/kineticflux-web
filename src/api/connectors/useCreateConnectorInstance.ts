import { useMutation, useQueryClient } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import type { CreateConnectorInstanceDTO } from './index';
import { createConnectorInstance } from './index';
import { connectorInstancesQueryKey } from './useConnectorInstances';

export function useCreateConnectorInstance(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (body: CreateConnectorInstanceDTO) => createConnectorInstance(orgId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
