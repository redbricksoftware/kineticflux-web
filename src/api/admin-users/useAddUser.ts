import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { AdminUserSummary, CreateUserPayload } from './types';

export function useAddUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateUserPayload) =>
      (await client.post<AdminUserSummary>('/admin/users', payload)).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
