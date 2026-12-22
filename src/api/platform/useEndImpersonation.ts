import { useMutation } from '@tanstack/react-query';
import { client } from '@/api/client';
import { impersonationChanged } from './useImpersonationCurrent';

export function useEndImpersonation() {
  return useMutation<void, Error, void>({
    mutationFn: async () => {
      await client.post('/platform/impersonate/end');
    },
    onSuccess: impersonationChanged,
  });
}
