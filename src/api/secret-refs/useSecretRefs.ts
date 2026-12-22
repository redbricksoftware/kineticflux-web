import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import type { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { createSecretRef, deleteSecretRef, listSecretRefs } from '@/api/secret-refs';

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
    mutationFn: (body: { name: string; kind: SecretKindENUM; value: string }) =>
      createSecretRef(orgId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['secretRefs', orgId] });
    },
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
      deleteSecretRef(orgId, secretRefId, { force }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['secretRefs', orgId] });
    },
  });
}
