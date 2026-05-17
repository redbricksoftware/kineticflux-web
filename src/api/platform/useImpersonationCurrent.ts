import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { ImpersonationCurrentDTO } from '@kineticflux/shared-dto/dist/platform/impersonationSession.dto';

export const IMPERSONATION_CURRENT_KEY = ['platform', 'impersonation', 'current'] as const;

export function useImpersonationCurrent() {
  return useQuery<ImpersonationCurrentDTO | null>({
    queryKey: IMPERSONATION_CURRENT_KEY,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data } = await client.get('/platform/impersonate/current');
      return data ?? null;
    },
  });
}
