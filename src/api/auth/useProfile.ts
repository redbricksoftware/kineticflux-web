import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface ProfileResponse {
  userId: string;
  emailOrUserName: string;
  name: string;
  preferredLanguage: string;
  preferredTheme: string;
  memberships: { organizationId: string | null; permissions: string[] }[];
}

export function useProfile() {
  return useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: async () => (await client.get<ProfileResponse>('/auth/profile')).data,
  });
}
