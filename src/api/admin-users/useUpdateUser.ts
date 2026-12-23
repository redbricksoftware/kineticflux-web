import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { showSaved } from '@/api/showSaved';
import type { AdminUserDetail, AdminUserSummary, UpdateUserPayload } from './types';

export function useUpdateUser(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateUserPayload) =>
      (await client.patch<AdminUserSummary>(`/admin/users/${userId}`, payload)).data,
    onSuccess: (_saved, sent) => {
      showSaved<AdminUserDetail>(qc, ['admin', 'users', userId], sent);
      void qc.invalidateQueries({ queryKey: ['admin', 'users', userId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
