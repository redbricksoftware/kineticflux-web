import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { AdminUserDetail } from './types';

export function useGetUser(userId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'users', userId],
    enabled: Boolean(userId),
    queryFn: async () =>
      (await client.get<AdminUserDetail>(`/admin/users/${userId}`)).data,
  });
}
