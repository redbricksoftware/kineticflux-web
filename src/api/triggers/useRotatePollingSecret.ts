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
import type { TriggerWithSecretDTO } from '@kineticflux/shared-dto/dist/triggers/triggerCreate.dto';
import { client } from '@/api/client';
import { useWebhookSecretCacheOptional } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { useAlertStore } from '@/stores/alertStore';

export function useRotatePollingSecret(orgId: string, flowId: string) {
  const cache = useWebhookSecretCacheOptional();
  const push = useAlertStore((s) => s.push);
  return useMutation<TriggerWithSecretDTO, AxiosError<unknown>, { vertexId: string }>({
    mutationFn: async ({ vertexId }) => {
      const res = await client.patch<TriggerWithSecretDTO>(
        `/organizations/${orgId}/flows/${flowId}/triggers/by-vertex/${vertexId}/rotate`,
        { target: 'polling' },
      );
      return res.data;
    },
    onSuccess: (data, { vertexId }) => {
      if (data.pollingSecret && cache) {
        cache.setPolling(vertexId, data.pollingSecret);
      }
    },
    onError: (err) => {
      const axiosErr = err as AxiosError<unknown>;
      if (axiosErr.response?.status === 404) {
        push({
          variant: 'error',
          title: 'Save the flow first',
          description: "This webhook isn't in the saved graph yet — Save, then try again.",
        });
        return;
      }
      push({ variant: 'error', title: 'Failed to rotate polling key' });
    },
  });
}
