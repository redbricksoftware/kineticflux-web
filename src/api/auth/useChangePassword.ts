import { useMutation } from '@tanstack/react-query';
import { client } from '@/api/client';

export function useChangePassword() {
  return useMutation({
    mutationFn: async (payload: { oldPassword: string; newPassword: string }) => {
      await client.post<void>('/auth/change-password', payload);
    },
  });
}
