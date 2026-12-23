import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { showSaved } from '@/api/showSaved';
import type { ProfileResponse, ProfileUser } from './useProfile';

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
    onSuccess: (_saved, sent) => {
      showSaved<ProfileResponse>(qc, ['auth', 'profile'], (old) => ({ ...old, user: { ...old.user, ...sent } }));
      void qc.invalidateQueries({ queryKey: ['auth', 'profile'] });
    },
  });
}
