import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { CONSENT_PENDING_KEY } from './usePendingConsents';

export function useAcknowledgeConsent(orgId: string) {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>, { noticeId: string; noticeVersion: number }>({
    mutationFn: async ({ noticeId, noticeVersion }) => {
      await client.post(`/organizations/${orgId}/consent/${noticeId}/acknowledge`, { noticeVersion });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CONSENT_PENDING_KEY });
    },
  });
}
