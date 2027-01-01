import { useCallback, useMemo } from 'react';
import { useEdges, useNodes } from '@xyflow/react';
import { getLatestVertexOutput } from '@/api/flows';
import { useTranslatedManifestsCtx } from '../nodes/TranslatedManifestsContext';
import {
  extractWebhookBodyJson,
  findFlowTriggers,
  findTriggerMapperSampleJson,
  readLastTestRunInput,
  type FlowTriggerOption,
} from '../runTestInput';

/**
 * Shared webhook-body dialog data for running a published flow (`mode: 'prod'`).
 * Seeds from the last received webhook body (`latest-output`), falling back to
 * a connected Data Mapper sample, the last browser test payload, or `{}`.
 */
export function useWebhookRunDialog(orgId: string, flowId: string) {
  const nodes = useNodes();
  const edges = useEdges();
  const manifestsById = useTranslatedManifestsCtx();

  const webhookTriggers = useMemo(
    () =>
      findFlowTriggers(
        nodes as Array<{ id: string; data?: Record<string, unknown> }>,
        manifestsById,
      ).filter((tr) => tr.kind === 'webhook'),
    [nodes, manifestsById],
  );

  const seedForTrigger = useCallback(
    (trigger: FlowTriggerOption): string => {
      const sample = findTriggerMapperSampleJson(
        trigger,
        nodes as Array<{ id: string; data?: Record<string, unknown> }>,
        edges,
      );
      return sample ?? readLastTestRunInput(flowId, trigger.id) ?? '{}';
    },
    [nodes, edges, flowId],
  );

  const asyncSeedForTrigger = useCallback(
    async (trigger: FlowTriggerOption): Promise<string | null> => {
      try {
        const latest = await getLatestVertexOutput(orgId, flowId, trigger.id);
        return extractWebhookBodyJson(latest.output);
      } catch {
        return null;
      }
    },
    [orgId, flowId],
  );

  return {
    webhookTriggers,
    hasWebhookTriggers: webhookTriggers.length > 0,
    seedForTrigger,
    asyncSeedForTrigger,
  };
}
