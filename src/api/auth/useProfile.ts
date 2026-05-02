import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';

export interface ProfileUser {
  userId: string;
  emailOrUserName: string;
  name: string;
  preferredLanguage: string | null;
  preferredTheme: string | null;
  isAccountActive: boolean;
}

export interface ProfileMembership {
  roleMembershipId: string;
  roleId: string;
  organizationId: string | null;
  isActive: boolean;
}

export interface ProfileResponse {
  user: ProfileUser;
  memberships: ProfileMembership[];
}

export function useProfile() {
  return useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: async () => (await client.get<ProfileResponse>('/auth/profile')).data,
  });
}
