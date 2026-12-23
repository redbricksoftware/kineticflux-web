import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type { ClosedAdministrator, CloseAdministratorPayload } from './types';

/**
 * Closes the account of somebody who is the last administrator or owner of an organization, and makes
 * others the owners of those organizations, all or nothing (D43). SUPER_ADMIN only.
 */
export function useCloseAdministrator(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CloseAdministratorPayload) =>
      (await client.post<ClosedAdministrator>(`/admin/users/${userId}/close-administrator`, payload)).data,
    onError: shownByCaller,
    // Also after an error: without an answer the account may have been closed.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      void qc.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
}

/** The organizations that a refusal with one of these codes names. */
function organizationsOf(err: unknown, codes: readonly string[]): string[] {
  const data = isAxiosError(err) ? (err.response?.data as { code?: unknown; organizationIds?: unknown } | null | undefined) : undefined;
  if (typeof data?.code !== 'string' || !codes.includes(data.code) || !Array.isArray(data.organizationIds)) return [];
  return data.organizationIds.filter((id): id is string => typeof id === 'string');
}

/** Those that would be left without an administrator, or without the owner they had (D34, D82). */
export const organizationsLeftAlone = (err: unknown) => organizationsOf(err, ['LAST_OWNER', 'LAST_ADMINISTRATOR']);

/** Those that have somebody else by now, so that staff may not name an owner there. */
export const organizationsNotLeftAlone = (err: unknown) => organizationsOf(err, ['ADMINISTRATOR_NOT_LOST']);

/** The organization whose new owner svc refused. An older svc does not name it. */
export function organizationOfRefusedOwner(err: unknown): string | undefined {
  const data = isAxiosError(err) ? (err.response?.data as { code?: unknown; organizationId?: unknown } | null | undefined) : undefined;
  return typeof data?.code === 'string' && data.code.startsWith('FIRST_OWNER_') && typeof data.organizationId === 'string' ? data.organizationId : undefined;
}
