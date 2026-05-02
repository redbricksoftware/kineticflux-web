import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

export function useRevokePlatformRole(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roleMembershipId: string) => {
      await client.delete(`/admin/users/${userId}/platform-role/${roleMembershipId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users', userId] });
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
