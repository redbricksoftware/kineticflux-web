import { useMutation } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { SetPasswordLinkResult } from './types';

/** Emails the person a new link to set their password. The earlier link stops working. */
export function useSendSetPasswordLink(userId: string) {
  return useMutation({
    mutationFn: async () => (await client.post<SetPasswordLinkResult>(`/admin/users/${userId}/set-password-link`)).data,
  });
}
