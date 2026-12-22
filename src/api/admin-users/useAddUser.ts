import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { CreatedUser, CreateUserPayload } from './types';

export function useAddUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateUserPayload) =>
      (await client.post<CreatedUser>('/admin/users', payload)).data,
    onError: () => {}, // the dialog shows the error, so the global alert would repeat it
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}
