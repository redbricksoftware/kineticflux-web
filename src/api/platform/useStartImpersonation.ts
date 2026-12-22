import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { IMPERSONATION_CURRENT_KEY } from './useImpersonationCurrent';
import type { StartImpersonationBodyDTO, ImpersonationSessionDTO } from '@kineticflux/shared-dto/platform/impersonationSession.dto';

export function useStartImpersonation() {
  const qc = useQueryClient();
  return useMutation<ImpersonationSessionDTO, Error, StartImpersonationBodyDTO>({
    onError: shownByCaller,
    mutationFn: async (body) => {
      const { data } = await client.post('/platform/impersonate', body);
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: IMPERSONATION_CURRENT_KEY });
    },
  });
}
