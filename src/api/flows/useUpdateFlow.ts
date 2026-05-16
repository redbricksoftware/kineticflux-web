/**
 * Convenience hook for patching a flow's metadata or graph data. Wraps
 * usePatchFlow with a stable interface that matches the plan's
 * useUpdateFlow naming convention.
 *
 * When the PATCH response includes `triggerSecrets` (a one-time reveal
 * envelope from svc for newly created webhook triggers), the plaintexts
 * are written into the canvas-scoped WebhookSecretCache so the apiKey
 * field can render them. The cache is only present when the hook is
 * called from inside the FlowsCanvasPage tree; on other screens the
 * envelope is silently ignored.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { UpdateFlowDTO } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { client } from '@/api/client';
import { flowQueryKey } from './useFlow';
import { flowsQueryKey } from './useListFlows';
import type { FlowWithTriggerSecrets } from './types';
import { useWebhookSecretCacheOptional } from '@/pages/FlowsCanvasPage/WebhookSecretCacheContext';
import { flowTriggersQueryKey } from '@/api/triggers';

export function useUpdateFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const cache = useWebhookSecretCacheOptional();
  return useMutation<FlowWithTriggerSecrets, AxiosError<unknown>, UpdateFlowDTO>({
    mutationFn: async (body) => {
      const res = await client.patch<FlowWithTriggerSecrets>(
        `/organizations/${orgId}/flows/${flowId}`,
        body,
      );
      return res.data;
    },
    onSuccess: (data) => {
      if (data.triggerSecrets && cache) {
        const entries = Object.entries(data.triggerSecrets).map(([vertexId, secrets]) => ({
          vertexId,
          signingSecret: secrets.signingSecret,
          pollingSecret: secrets.pollingSecret,
        }));
        cache.bulkSet(entries);
      }
      qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      qc.invalidateQueries({ queryKey: flowTriggersQueryKey(orgId, flowId) });
    },
  });
}
