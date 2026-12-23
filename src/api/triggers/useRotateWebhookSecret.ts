/**
 * Mutation hook for the rotate-by-vertex endpoint on a webhook trigger.
 *
 * PATCH /organizations/:orgId/flows/:flowId/triggers/by-vertex/:vertexId/rotate
 *
 * On success the new plaintext signingSecret is written into the
 * canvas-scoped WebhookSecretCache (when present) so the apiKey field
 * re-renders immediately. The old SecretRef is soft-deleted server-side
 * — re-issuing a previous request with the old key returns 401.
 *
 * On error the user gets a toast — a 404 specifically means the vertex
 * isn't in the saved graph yet (no Trigger row was synced), which happens
 * when the user adds a webhook node and clicks Rotate before Save.
 */
import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import type { TriggerWithSecretDTO } from '@kineticflux/shared-dto/triggers/triggerCreate.dto';
import { client } from '@/api/client';
import { useWebhookSecretCacheOptional } from '@/canvas/WebhookSecretCacheContext';
import { useAlertStore } from '@/stores/alertStore';

export function useRotateWebhookSecret(orgId: string, flowId: string) {
  const cache = useWebhookSecretCacheOptional();
  const push = useAlertStore((s) => s.push);
  const { t } = useTranslation('canvas');
  return useMutation<TriggerWithSecretDTO, AxiosError<unknown>, { vertexId: string }>({
    mutationFn: async ({ vertexId }) => {
      const res = await client.patch<TriggerWithSecretDTO>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/triggers/by-vertex/${encodeURIComponent(vertexId)}/rotate`,
      );
      // Not returned, because react-query keeps what is (web-908-02).
      const { signingSecret, ...rest } = res.data;
      if (signingSecret) cache?.setSigning(vertexId, signingSecret);
      // Note: this bare PATCH sends no body, so svc defaults target='signing'
      // and pollingSecret is always null in the response. The pollingSecret
      // branch would never execute here — polling rotation has its own hook
      // (useRotatePollingSecret). Dead branch removed (web-08-F1).
      return { ...rest, signingSecret: null, pollingSecret: null };
    },
    onError: (err) => {
      if (err.response?.status === 404) {
        push({
          variant: 'error',
          title: t('rotate.saveFirstToast.title'),
          description: t('rotate.saveFirstToast.description'),
        });
        return;
      }
      push({ variant: 'error', title: t('rotate.signingFailedToast') });
    },
  });
}
