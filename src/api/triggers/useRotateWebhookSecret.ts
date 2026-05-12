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
import type { TriggerWithSecretDTO } from '@kineticflux/shared-dto/dist/triggers/triggerCreate.dto';
import { client } from '@/api/client';
import { useWebhookSecretCacheOptional } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { useAlertStore } from '@/stores/alertStore';

export function useRotateWebhookSecret(orgId: string, flowId: string) {
  const cache = useWebhookSecretCacheOptional();
  const push = useAlertStore((s) => s.push);
  return useMutation<TriggerWithSecretDTO, AxiosError<unknown>, { vertexId: string }>({
    mutationFn: async ({ vertexId }) => {
      const res = await client.patch<TriggerWithSecretDTO>(
        `/organizations/${orgId}/flows/${flowId}/triggers/by-vertex/${vertexId}/rotate`,
      );
      return res.data;
    },
    onSuccess: (data, { vertexId }) => {
      if (data.signingSecret && cache) {
        cache.setSigning(vertexId, data.signingSecret);
      }
      if (data.pollingSecret && cache) {
        cache.setPolling(vertexId, data.pollingSecret);
      }
    },
    onError: (err) => {
      if (err.response?.status === 404) {
        push({
          variant: 'error',
          title: 'Save the flow first',
          description: "This webhook isn't in the saved graph yet — Save, then try again.",
        });
        return;
      }
      push({ variant: 'error', title: 'Failed to rotate signing key' });
    },
  });
}
