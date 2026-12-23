/**
 * Mutation hook for rotating a webhook trigger's polling API key.
 *
 * Calls the same rotate-by-vertex endpoint as useRotateWebhookSecret but
 * with `{ target: 'polling' }` in the body, which tells the backend to
 * rotate only the polling credential. The new plaintext pollingSecret is
 * written into the canvas-scoped WebhookSecretCache so the polling-key
 * reveal block re-renders immediately.
 *
 * On error the user gets a toast — a 404 means the vertex isn't in the
 * saved graph yet (no Trigger row was synced), which happens when the
 * user adds a webhook node and clicks Rotate before Save.
 */
import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import type { TriggerWithSecretDTO } from '@kineticflux/shared-dto/triggers/triggerCreate.dto';
import { client } from '@/api/client';
import { useWebhookSecretCacheOptional } from '@/canvas/WebhookSecretCacheContext';
import { useAlertStore } from '@/stores/alertStore';

export function useRotatePollingSecret(orgId: string, flowId: string) {
  const cache = useWebhookSecretCacheOptional();
  const push = useAlertStore((s) => s.push);
  const { t } = useTranslation('canvas');
  return useMutation<TriggerWithSecretDTO, AxiosError<unknown>, { vertexId: string }>({
    mutationFn: async ({ vertexId }) => {
      const res = await client.patch<TriggerWithSecretDTO>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/triggers/by-vertex/${encodeURIComponent(vertexId)}/rotate`,
        { target: 'polling' },
      );
      // Not returned, because react-query keeps what is (web-908-02).
      const { pollingSecret, ...rest } = res.data;
      if (pollingSecret) cache?.setPolling(vertexId, pollingSecret);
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
      push({ variant: 'error', title: t('rotate.pollingFailedToast') });
    },
  });
}
