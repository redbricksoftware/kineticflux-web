import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SecretKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { createSecretRef, deleteSecretRef, listSecretRefs, type SecretRefSummary } from '@/api/secret-refs';

export const secretRefsKey = (orgId: string, kind?: SecretKindENUM) =>
  ['secretRefs', orgId, kind ?? 'all'] as const;

export function useSecretRefs(orgId: string, kind?: SecretKindENUM) {
  return useQuery({
    queryKey: secretRefsKey(orgId, kind),
    queryFn: () => listSecretRefs(orgId, kind),
    enabled: Boolean(orgId),
  });
}

export function useCreateSecretRef(orgId: string, kind?: SecretKindENUM) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; kind: SecretKindENUM; value: string }) =>
      createSecretRef(orgId, body),
    onSuccess: (created) => {
      qc.setQueryData<SecretRefSummary[]>(
        secretRefsKey(orgId, kind),
        (prev) => {
          const next = prev ? [...prev, created] : [created];
          return next.sort((a, b) => a.name.localeCompare(b.name));
        },
      );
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
    mutationFn: ({ secretRefId, force }: DeleteSecretRefVars) =>
      deleteSecretRef(orgId, secretRefId, { force }),
    onSuccess: (_data, { secretRefId }) => {
      qc.setQueryData<SecretRefSummary[]>(
        secretRefsKey(orgId),
        (prev) => prev?.filter((r) => r.secretRefId !== secretRefId) ?? [],
      );
    },
  });
}
