import { useQuery } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import type { ImpersonationCurrentDTO } from '@kineticflux/shared-dto/platform/impersonationSession.dto';

export const IMPERSONATION_CURRENT_KEY = ['platform', 'impersonation', 'current'] as const;

export function useImpersonationCurrent() {
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN),
  );
  return useQuery<ImpersonationCurrentDTO | null>({
    queryKey: IMPERSONATION_CURRENT_KEY,
    enabled: isPlatformAdmin,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data } = await client.get<ImpersonationCurrentDTO | null>('/platform/impersonate/current');
      return data ?? null;
    },
  });
}
