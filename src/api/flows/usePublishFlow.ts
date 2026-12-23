import { useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { flowInterfaceQueryKey } from './useFlowInterface';
import { flowTriggersQueryKey } from '@/api/triggers';
import { takeSecrets } from '@/canvas/triggerSecretHandover';
import { useWebhookSecretCacheOptional } from '@/canvas/WebhookSecretCacheContext';
import type { FlowWithTriggerSecrets } from './types';
import { flowQueryKey } from './useFlow';
import { flowComponentDriftQueryKey } from './useFlowComponentDrift';
import { orgFlowDriftSummaryQueryKey } from './useOrgFlowDriftSummary';

/**
 * A mistake that did not stop the flow from being published. Mirrors
 * `FlowGraphWarning` of shared-dto 0.0.317; use that type after the next bump.
 * `inputNames`: required inputs that no run supplies; empty when nothing ever
 * starts the step.
 */
export interface FlowGraphWarning {
  code: 'STEP_NEVER_RUNS';
  nodeId: string;
  inputNames: string[];
}

/** A trigger that stays off after publishing, because somebody switched it off. */
export interface TriggerSwitchedOffWarning {
  code: 'TRIGGER_SWITCHED_OFF';
  nodeId: string;
}

export interface PublishFlowResult {
  flowId: string;
  publishedVersionId: string;
  publishedVersionNumber: number;
  publishedAt: string;
  /** Absent from an svc that does not check for them yet. */
  warnings?: (FlowGraphWarning | TriggerSwitchedOffWarning)[];
  triggerSecrets?: FlowWithTriggerSecrets['triggerSecrets'];
}

export function usePublishFlow(orgId: string, flowId: string) {
  const qc = useQueryClient();
  const cache = useWebhookSecretCacheOptional();
  return useMutation({
    onError: shownByCaller,
    /** `expectedVersionId`: publish this version, or nothing if somebody has saved another one since (409 FLOW_VERSION_STALE). */
    mutationFn: async (expectedVersionId: string | undefined) => {
      const res = await client.post<PublishFlowResult>(
        `/organizations/${orgId}/flows/${flowId}/publish`,
        expectedVersionId ? { expectedVersionId } : undefined,
      );
      return takeSecrets(res.data, cache?.bulkSet);
    },
    onSuccess: () => {
      // The triggers follow the published version.
      void qc.invalidateQueries({ queryKey: flowTriggersQueryKey(orgId, flowId) });
      void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      // Refresh the canvas "Updates N" drift badge — drift is computed against
      // the published version, so publishing an upgrade should clear it live.
      void qc.invalidateQueries({ queryKey: flowComponentDriftQueryKey(orgId, flowId) });
      // Refresh the Flows-list drift summary — publishing can change this
      // flow's published drift count/severity.
      void qc.invalidateQueries({ queryKey: orgFlowDriftSummaryQueryKey(orgId) });
      // The Run dialog asks for the inputs of the published version (web-041-08).
      void qc.invalidateQueries({ queryKey: flowInterfaceQueryKey(orgId, flowId) });
    },
  });
}
