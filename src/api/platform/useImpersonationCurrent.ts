import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import { tellOtherTabs } from '@/auth/sessionChannel';
import type { ImpersonationCurrentDTO } from '@kineticflux/shared-dto/platform/impersonationSession.dto';

export const IMPERSONATION_CURRENT_KEY = ['platform', 'impersonation', 'current'] as const;

/**
 * For svc all requests of this browser are now those of another person, though
 * the signed-in user is the same. Also drops the page out of the address space
 * of the target organization, so that useActiveOrgId starts afresh (Bug #32).
 */
export function impersonationChanged(): void {
  tellOtherTabs({ type: 'impersonation-changed' });
  useAuthStore.getState().leave('/home');
}

export function useImpersonationCurrent() {
  const qc = useQueryClient();
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN),
  );
  return useQuery<ImpersonationCurrentDTO | null>({
    queryKey: IMPERSONATION_CURRENT_KEY,
    enabled: isPlatformAdmin,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    // Otherwise the end of an impersonation goes unnoticed after a refusal.
    meta: { keepWhenRefused: true },
    queryFn: async () => {
      const answer = await client.get<ImpersonationCurrentDTO | ''>('/platform/impersonate/current');
      const data = answer.data || null; // for "none" svc sends an empty body, which axios makes ''
      const known = qc.getQueryData<ImpersonationCurrentDTO | null>(IMPERSONATION_CURRENT_KEY);
      if (known !== undefined && known?.session.id !== data?.session.id) {
        // It ran out, or changed on another device.
        impersonationChanged();
        return new Promise<never>(() => {});
      }
      return data;
    },
  });
}
