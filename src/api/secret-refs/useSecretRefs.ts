import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dependentFlowsOf } from '@/api/dependency-graph/dependentFlowsOf';
import { secretRefDependentsQueryKey } from '@/api/dependency-graph/useDependents';
import { shownByCaller } from '@/api/shownByCaller';
import type { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { createSecretRef, deleteSecretRef, listSecretRefs, setSecretRefAllowedOnAgents, type NewSecretRef } from '@/api/secret-refs';

export const secretRefsKey = (orgId: string, kind?: SecretKindENUM) =>
  ['secretRefs', orgId, kind ?? 'all'] as const;

export function useSecretRefs(orgId: string, kind?: SecretKindENUM) {
  return useQuery({
    queryKey: secretRefsKey(orgId, kind),
    queryFn: () => listSecretRefs(orgId, kind),
    enabled: Boolean(orgId),
  });
}

export function useCreateSecretRef(orgId: string, _kind?: SecretKindENUM) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (body: NewSecretRef) =>
      createSecretRef(orgId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['secretRefs', orgId] });
    },
  });
}

export function useSetSecretRefAllowedOnAgents(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ secretRefId, allowed }: { secretRefId: string; allowed: boolean }) => setSecretRefAllowedOnAgents(orgId, secretRefId, allowed),
    // Until the list is here again, the switch is off limits: it would show the old answer.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['secretRefs', orgId] }),
  });
}

export interface DeleteSecretRefVars {
  secretRefId: string;
  force?: boolean;
}

export function useDeleteSecretRef(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ secretRefId, force }: DeleteSecretRefVars) =>
      deleteSecretRef(orgId, secretRefId, { force }).catch((err: unknown) => {
        // The dialog that asked shows them then, instead of the plain delete again.
        const dependents = dependentFlowsOf(err);
        if (dependents) qc.setQueryData(secretRefDependentsQueryKey(orgId, secretRefId), dependents);
        throw err;
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['secretRefs', orgId] });
    },
  });
}
