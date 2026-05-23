import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReconcileResultDTO } from './index';
import { reconcileOrg } from './index';

export function useReconcileOrg(orgId: string) {
  const qc = useQueryClient();
  return useMutation<ReconcileResultDTO, Error, void>({
    mutationFn: () => reconcileOrg(orgId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dependency-graph'] });
    },
  });
}
