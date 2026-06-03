import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { ImpersonationSessionDetailDTO } from '@kineticflux/shared-dto/platform/impersonationElevation.dto';

export function useImpersonationSession(id: string | null | undefined) {
  return useQuery<ImpersonationSessionDetailDTO>({
    queryKey: ['platform', 'impersonation', 'session', id],
    enabled: !!id,
    queryFn: async () => {
      const { data } = await client.get<ImpersonationSessionDetailDTO>(`/platform/impersonate/sessions/${id}`);
      return data;
    },
  });
}
