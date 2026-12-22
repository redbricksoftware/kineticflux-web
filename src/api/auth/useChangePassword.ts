import { useMutation } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { AuthUser } from '@/auth/authStore';

export interface ChangePasswordResponse {
  accessToken: string;
  user: AuthUser;
}

export function useChangePassword() {
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (payload: { oldPassword: string; newPassword: string }) => {
      const res = await client.post<ChangePasswordResponse>('/auth/change-password', payload);
      return res.data;
    },
  });
}
