import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';

export function useRevokePlatformRole(userId: string) {
  return useInvalidatingMutation(
    async (roleMembershipId: string) => {
      await client.delete(`/admin/users/${userId}/platform-role/${roleMembershipId}`);
    },
    { invalidateKeys: [['admin', 'users', userId], ['admin', 'users']], useShownByCaller: false },
  );
}
