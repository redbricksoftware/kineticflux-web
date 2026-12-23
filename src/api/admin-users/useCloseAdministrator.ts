import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { isUuid } from '@/lib/uuid';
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

/** That there would be no administrator, or not the owner they had (D34, D82). */
const LEFT_ALONE = ['LAST_OWNER', 'LAST_ADMINISTRATOR'];
/** That there is somebody else by now, so that staff may not name an owner there. */
const NOT_LEFT_ALONE = ['ADMINISTRATOR_NOT_LOST'];

/** What a refusal with one of these codes gives as `organizationIds`. */
function namedBy(err: unknown, codes: readonly string[]): unknown[] {
  const data = isAxiosError(err) ? (err.response?.data as { code?: unknown; organizationIds?: unknown } | null | undefined) : undefined;
  return typeof data?.code === 'string' && codes.includes(data.code) && Array.isArray(data.organizationIds) ? data.organizationIds : [];
}

const isId = (id: unknown): id is string => typeof id === 'string' && isUuid(id);

/** All of them or none: with one missing svc would refuse again. */
function organizationsOf(err: unknown, codes: readonly string[]): string[] {
  const named = namedBy(err, codes);
  return named.every(isId) ? named : [];
}

export const organizationsLeftAlone = (err: unknown) => organizationsOf(err, LEFT_ALONE);
export const organizationsNotLeftAlone = (err: unknown) => organizationsOf(err, NOT_LEFT_ALONE);

/** svc names organizations, but not by their ids: its error filter can hide these. */
export const areOrganizationsUnreadable = (err: unknown) => !namedBy(err, [...LEFT_ALONE, ...NOT_LEFT_ALONE]).every(isId);

/** The organization whose new owner svc refused. An older svc does not name it. */
export function organizationOfRefusedOwner(err: unknown): string | undefined {
  const data = isAxiosError(err) ? (err.response?.data as { code?: unknown; organizationId?: unknown } | null | undefined) : undefined;
  return typeof data?.code === 'string' && data.code.startsWith('FIRST_OWNER_') && typeof data.organizationId === 'string' ? data.organizationId : undefined;
}
