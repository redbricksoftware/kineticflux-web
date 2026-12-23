import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dependentFlowsOf } from '@/api/dependency-graph/dependentFlowsOf';
import { connectorInstanceDependentsQueryKey } from '@/api/dependency-graph/useDependents';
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
      deleteConnectorInstance(orgId, connectorInstanceId, { force }).catch((err: unknown) => {
        // The dialog that asked shows them then, instead of the plain delete again.
        const dependents = dependentFlowsOf(err);
        if (dependents) qc.setQueryData(connectorInstanceDependentsQueryKey(orgId, connectorInstanceId), dependents);
        throw err;
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
    },
  });
}
