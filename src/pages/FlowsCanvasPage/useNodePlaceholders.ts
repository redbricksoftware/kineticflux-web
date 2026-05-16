import { useMemo } from 'react';
import { useFlowTriggers } from '@/api/triggers/useFlowTriggers';

export interface NodePlaceholders {
  backendUrl: string;
  flowId: string;
  triggerId: string | undefined;
}

/**
 * Resolve the canvas substitution context for inputs that declare
 * `readOnly: true` and contain `{{backendUrl}}` / `{{flowId}}` /
 * `{{triggerId}}` placeholders (Webhook trigger's endpoint URL + curl).
 *
 * `triggerId` is the uuidv7 primary key on the Trigger row, NOT the canvas
 * `nodeId` (= Trigger.vertexId). Posting to `/webhooks/:flowId/:vertexId`
 * yields 401 NOT_FOUND — the ingress controller looks up by triggerId.
 * Returns `undefined` for `triggerId` until the flow has been saved at
 * least once (no Trigger row exists yet), in which case the renderer
 * leaves the literal `{{triggerId}}` token in the URL as a cue.
 */
export function useNodePlaceholders(
  orgId: string,
  flowId: string | undefined,
  nodeId: string,
): NodePlaceholders {
  const { data: triggers } = useFlowTriggers(orgId, flowId ?? '');
  const triggerId = useMemo(
    () => triggers?.find((t) => t.vertexId === nodeId)?.triggerId,
    [triggers, nodeId],
  );
  return useMemo(
    () => ({
      backendUrl:
        (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
        (typeof window !== 'undefined' ? window.location.origin : ''),
      flowId: flowId ?? '',
      triggerId,
    }),
    [flowId, triggerId],
  );
}
