import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { client } from '@/api/client';
import { normalizeEnvelope, type PaginatedEnvelope } from '@/api/lib/list-envelope';
import type { AdminUserSummary, ListUsersParams } from './types';

interface RawAdminUser {
  userId: string;
  emailOrUserName: string;
  name: string;
  isAccountActive?: boolean;
  preferredLanguage?: string | null;
  preferredTheme?: string | null;
  createdAt?: string;
  standardFields?: { createdDate?: string };
  platformRole?: AdminUserSummary['platformRole'];
  // The svc endpoint (/admin/users) returns a DTO projection via
  // toAdminSummary() in adminUser.service.ts — only whitelisted safe fields are
  // included (userId, emailOrUserName, name, isAccountActive, prefs,
  // platformRole). hashedPassword is NOT sent (web-30-F3: backend remediated,
  // svc/src/auth/services/adminUser.service.ts confirmed). This adapter retains
  // an explicit field whitelist as defence-in-depth so any future projection
  // regression on the svc side does not silently forward new fields to the UI.
}

function adaptUser(raw: RawAdminUser): AdminUserSummary {
  return {
    userId: raw.userId,
    emailOrUserName: raw.emailOrUserName,
    name: raw.name,
    isAccountActive: raw.isAccountActive ?? true,
    preferredLanguage: raw.preferredLanguage ?? undefined,
    preferredTheme: raw.preferredTheme ?? undefined,
    createdAt: raw.standardFields?.createdDate ?? raw.createdAt ?? '',
    platformRole: raw.platformRole ?? null,
  };
}

export function useListUsers(params: ListUsersParams) {
  const queryParams: Record<string, string> = {};
  if (params.search) queryParams.search = params.search;
  if (typeof params.page === 'number') queryParams.page = String(params.page);
  if (typeof params.pageSize === 'number') queryParams.pageSize = String(params.pageSize);
  if (params.status) queryParams.status = params.status;
  if (params.platformRole) queryParams.platformRole = params.platformRole;

  return useQuery({
    queryKey: ['admin', 'users', params],
    queryFn: async (): Promise<PaginatedEnvelope<AdminUserSummary>> => {
      const res = await client.get('/admin/users', { params: queryParams });
      return normalizeEnvelope(res.data, adaptUser);
    },
    placeholderData: keepPreviousData,
  });
}
