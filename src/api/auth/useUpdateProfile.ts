import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface UpdateProfilePayload {
  name?: string;
  preferredLanguage?: string;
  preferredTheme?: string;
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UpdateProfilePayload) =>
      (await client.patch('/auth/update-profile', payload)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'profile'] }),
  });
}
