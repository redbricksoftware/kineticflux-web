import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { AdminUserSummary, UpdateUserPayload } from './types';

export function useUpdateUser(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateUserPayload) =>
      (await client.patch<AdminUserSummary>(`/admin/users/${userId}`, payload)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users', userId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
