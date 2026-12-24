import { useQuery } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { useInvalidatingMutation, useOrgQuery } from '@/api/lib/queryFactories';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import type { ConsentNotice } from '@kineticflux/shared-dto/consent/consentNotice.entity';
import type { ConsentAcknowledgement } from '@kineticflux/shared-dto/consent/consentAcknowledgement.entity';
import type {
  CreateConsentNoticeDTO,
  UpdateConsentNoticeDTO,
} from '@kineticflux/shared-dto/consent/consentNotice.dto';

export const ADMIN_CONSENT_NOTICES_KEY = ['admin', 'consent-notices'] as const;

export type ConsentNoticeLifecycleAction = 'publish' | 'bump-version' | 'archive';

export interface ConsentNoticeAcksPage {
  items: ConsentAcknowledgement[];
  total: number;
}

/** Lists every consent notice in any status. Platform-admin only. */
export function useAdminConsentNotices() {
  return useQuery({
    queryKey: ADMIN_CONSENT_NOTICES_KEY,
    queryFn: async (): Promise<ConsentNotice[]> =>
      (await client.get<ConsentNotice[]>('/admin/consent-notices')).data,
  });
}

export function useCreateConsentNotice() {
  return useInvalidatingMutation<ConsentNotice, AxiosError<unknown>, CreateConsentNoticeDTO>(
    async (body) => (await client.post<ConsentNotice>('/admin/consent-notices', body)).data,
    { invalidateKeys: [ADMIN_CONSENT_NOTICES_KEY] },
  );
}

export function useUpdateConsentNotice(noticeId: string) {
  const { t } = useTranslation(['errors']);
  const push = useAlertStore((s) => s.push);
  return useInvalidatingMutation<ConsentNotice, AxiosError<unknown>, UpdateConsentNoticeDTO>(
    async (body) => (await client.patch<ConsentNotice>(`/admin/consent-notices/${noticeId}`, body)).data,
    {
      invalidateKeys: [ADMIN_CONSENT_NOTICES_KEY],
      useShownByCaller: false,
      onError: (err) => {
        push({ variant: 'error', title: messageFor(err, t) });
      },
    },
  );
}

/** Publish / bump-version / archive — three lifecycle routes, one mutation. */
export function useConsentNoticeAction() {
  const { t } = useTranslation(['errors']);
  const push = useAlertStore((s) => s.push);
  return useInvalidatingMutation<
    ConsentNotice,
    AxiosError<unknown>,
    { noticeId: string; action: ConsentNoticeLifecycleAction }
  >(
    async ({ noticeId, action }) =>
      (await client.post<ConsentNotice>(`/admin/consent-notices/${noticeId}/${action}`)).data,
    {
      invalidateKeys: [ADMIN_CONSENT_NOTICES_KEY],
      useShownByCaller: false,
      onError: (err) => {
        push({ variant: 'error', title: messageFor(err, t) });
      },
    },
  );
}

/** Paginated acknowledgement audit trail for one notice — fixed pageSize=25. */
export function useConsentNoticeAcks(noticeId: string | null, page: number) {
  return useOrgQuery<ConsentNoticeAcksPage>(
    noticeId,
    [...ADMIN_CONSENT_NOTICES_KEY, noticeId ?? 'none', 'acknowledgements', page],
    async () =>
      (
        await client.get<ConsentNoticeAcksPage>(
          `/admin/consent-notices/${noticeId}/acknowledgements`,
          { params: { page, pageSize: 25 } },
        )
      ).data,
  );
}
