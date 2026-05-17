import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { IMPERSONATION_CURRENT_KEY } from './useImpersonationCurrent';

export function useEndImpersonation() {
  const qc = useQueryClient();
  return useMutation<void, Error, void>({
    mutationFn: async () => {
      await client.post('/platform/impersonate/end');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: IMPERSONATION_CURRENT_KEY });
    },
  });
}
