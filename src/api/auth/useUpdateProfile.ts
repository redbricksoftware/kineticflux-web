import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { ProfileUser } from './useProfile';

export interface UpdateProfilePayload {
  name?: string;
  preferredLanguage?: string;
  preferredTheme?: string;
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateProfilePayload) =>
      (await client.patch<ProfileUser>('/auth/update-profile', payload)).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['auth', 'profile'] }),
  });
}
