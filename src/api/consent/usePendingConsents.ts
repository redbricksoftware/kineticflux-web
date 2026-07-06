import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';

export const CONSENT_PENDING_KEY = ['consent', 'pending'] as const;
export const consentPendingKey = (orgId: string) => [...CONSENT_PENDING_KEY, orgId] as const;

export function usePendingConsents(orgId: string | null) {
  return useQuery({
    queryKey: consentPendingKey(orgId ?? 'none'),
    enabled: !!orgId,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<PendingConsentNoticeDTO[]> => {
      const res = await client.get<PendingConsentNoticeDTO[]>(`/organizations/${orgId}/consent/pending`);
      return res.data;
    },
  });
}
