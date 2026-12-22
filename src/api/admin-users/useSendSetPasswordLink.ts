import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { SetPasswordLinkResult } from './types';

/** Emails the person a new link to set their password. The earlier link stops working. */
export function useSendSetPasswordLink(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await client.post<SetPasswordLinkResult>(`/admin/users/${userId}/set-password-link`)).data,
    // A refusal means that the account changed: a password was set, or it was closed.
    // Not onError, with which this hook would have to say itself what went wrong.
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users', userId] }),
  });
}
