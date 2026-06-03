import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { AdminUserMembership, GrantPlatformRolePayload } from './types';

export function useGrantPlatformRole(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: GrantPlatformRolePayload) =>
      (
        await client.post<AdminUserMembership>(
          `/admin/users/${userId}/platform-role`,
          payload,
        )
      ).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users', userId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
