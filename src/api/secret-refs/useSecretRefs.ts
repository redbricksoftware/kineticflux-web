import { useQueryClient } from '@tanstack/react-query';
import { dependentFlowsOf } from '@/api/dependency-graph/dependentFlowsOf';
import { secretRefDependentsQueryKey } from '@/api/dependency-graph/useDependents';
import { useInvalidatingMutation, useOrgQuery } from '@/api/lib/queryFactories';
import type { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import {
  createSecretRef,
  deleteSecretRef,
  listSecretRefs,
  setSecretRefAllowedOnAgents,
  type NewSecretRef,
} from '@/api/secret-refs';

export const secretRefsKey = (orgId: string, kind?: SecretKindENUM) =>
  ['secretRefs', orgId, kind ?? 'all'] as const;

export function useSecretRefs(orgId: string, kind?: SecretKindENUM) {
  return useOrgQuery(orgId, secretRefsKey(orgId, kind), () => listSecretRefs(orgId, kind));
}

export function useCreateSecretRef(orgId: string, _kind?: SecretKindENUM) {
  return useInvalidatingMutation((body: NewSecretRef) => createSecretRef(orgId, body), {
    invalidateKeys: [['secretRefs', orgId]],
  });
}

export function useSetSecretRefAllowedOnAgents(orgId: string) {
  return useInvalidatingMutation(
    ({ secretRefId, allowed }: { secretRefId: string; allowed: boolean }) =>
      setSecretRefAllowedOnAgents(orgId, secretRefId, allowed),
    {
      // Until the list is here again, the switch is off limits: it would show the old answer.
      invalidateKeys: [['secretRefs', orgId]],
      awaitInvalidation: true,
    },
  );
}

export interface DeleteSecretRefVars {
  secretRefId: string;
  force?: boolean;
}

export function useDeleteSecretRef(orgId: string) {
  const qc = useQueryClient();
  return useInvalidatingMutation(
    ({ secretRefId, force }: DeleteSecretRefVars) =>
      deleteSecretRef(orgId, secretRefId, { force }).catch((err: unknown) => {
        // The dialog that asked shows them then, instead of the plain delete again.
        const dependents = dependentFlowsOf(err);
        if (dependents) qc.setQueryData(secretRefDependentsQueryKey(orgId, secretRefId), dependents);
        throw err;
      }),
    { invalidateKeys: [['secretRefs', orgId]] },
  );
}
