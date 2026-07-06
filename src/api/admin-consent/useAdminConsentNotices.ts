import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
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
    queryFn: async (): Promise<ConsentNotice[]> => {
      const res = await client.get<ConsentNotice[]>('/admin/consent-notices');
      return res.data;
    },
  });
}

export function useCreateConsentNotice() {
  const qc = useQueryClient();
  const { t } = useTranslation(['errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation<ConsentNotice, AxiosError<unknown>, CreateConsentNoticeDTO>({
    mutationFn: async (body) => {
      const res = await client.post<ConsentNotice>('/admin/consent-notices', body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_CONSENT_NOTICES_KEY });
    },
    // Own onError so the global MutationCache.onError skips this hook (no double-toast).
    onError: (err) => {
      push({ variant: 'error', title: messageFor(err, t) });
    },
  });
}

export function useUpdateConsentNotice(noticeId: string) {
  const qc = useQueryClient();
  const { t } = useTranslation(['errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation<ConsentNotice, AxiosError<unknown>, UpdateConsentNoticeDTO>({
    mutationFn: async (body) => {
      const res = await client.patch<ConsentNotice>(`/admin/consent-notices/${noticeId}`, body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_CONSENT_NOTICES_KEY });
    },
    onError: (err) => {
      push({ variant: 'error', title: messageFor(err, t) });
    },
  });
}

/** Publish / bump-version / archive — three lifecycle routes, one mutation. */
export function useConsentNoticeAction() {
  const qc = useQueryClient();
  const { t } = useTranslation(['errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation<
    ConsentNotice,
    AxiosError<unknown>,
    { noticeId: string; action: ConsentNoticeLifecycleAction }
  >({
    mutationFn: async ({ noticeId, action }) => {
      const res = await client.post<ConsentNotice>(`/admin/consent-notices/${noticeId}/${action}`);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_CONSENT_NOTICES_KEY });
    },
    onError: (err) => {
      push({ variant: 'error', title: messageFor(err, t) });
    },
  });
}

/** Paginated acknowledgement audit trail for one notice — fixed pageSize=25. */
export function useConsentNoticeAcks(noticeId: string | null, page: number) {
  return useQuery({
    queryKey: [...ADMIN_CONSENT_NOTICES_KEY, noticeId ?? 'none', 'acknowledgements', page],
    enabled: !!noticeId,
    queryFn: async (): Promise<ConsentNoticeAcksPage> => {
      const res = await client.get<ConsentNoticeAcksPage>(
        `/admin/consent-notices/${noticeId}/acknowledgements`,
        { params: { page, pageSize: 25 } },
      );
      return res.data;
    },
  });
}
