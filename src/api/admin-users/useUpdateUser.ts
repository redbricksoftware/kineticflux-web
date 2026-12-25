import { useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import { showSaved } from '@/api/showSaved';
import type { AdminUserDetail, AdminUserSummary, UpdateUserPayload } from './types';

export function useUpdateUser(userId: string) {
  const qc = useQueryClient();
  return useInvalidatingMutation(
    async (payload: UpdateUserPayload) =>
      (await client.patch<AdminUserSummary>(`/admin/users/${userId}`, payload)).data,
    {
      invalidateKeys: [['admin', 'users', userId], ['admin', 'users']],
      useShownByCaller: false,
      onSuccess: (_saved, sent) => {
        showSaved<AdminUserDetail>(qc, ['admin', 'users', userId], sent);
      },
    },
  );
}
