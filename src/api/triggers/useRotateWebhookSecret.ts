/**
 * Mutation hook for the rotate-by-vertex endpoint on a webhook trigger.
 *
 * PATCH /organizations/:orgId/flows/:flowId/triggers/by-vertex/:vertexId/rotate
 *
 * On success the new plaintext signingSecret is written into the
 * canvas-scoped WebhookSecretCache (when present) so the apiKey field
 * re-renders immediately. The old SecretRef is soft-deleted server-side
 * — re-issuing a previous request with the old key returns 401.
 */
import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { TriggerWithSecretDTO } from '@kineticflux/shared-dto/dist/triggers/triggerCreate.dto';
import { client } from '@/api/client';
import { useWebhookSecretCacheOptional } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';

export function useRotateWebhookSecret(orgId: string, flowId: string) {
  const cache = useWebhookSecretCacheOptional();
  return useMutation<TriggerWithSecretDTO, AxiosError<unknown>, { vertexId: string }>({
    mutationFn: async ({ vertexId }) => {
      const res = await client.patch<TriggerWithSecretDTO>(
        `/organizations/${orgId}/flows/${flowId}/triggers/by-vertex/${vertexId}/rotate`,
      );
      return res.data;
    },
    onSuccess: (data, { vertexId }) => {
      if (data.signingSecret && cache) {
        cache.set(vertexId, data.signingSecret);
      }
    },
  });
}
