import { useMutation } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { impersonationChanged } from './useImpersonationCurrent';
import type { StartImpersonationBodyDTO, ImpersonationSessionDTO } from '@kineticflux/shared-dto/platform/impersonationSession.dto';

export function useStartImpersonation() {
  return useMutation<ImpersonationSessionDTO, Error, StartImpersonationBodyDTO>({
    onError: shownByCaller,
    mutationFn: async (body) => {
      const { data } = await client.post('/platform/impersonate', body);
      return data;
    },
    onSuccess: impersonationChanged,
  });
}
