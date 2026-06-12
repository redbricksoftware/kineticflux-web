/**
 * Fetch the Trigger rows attached to a flow.
 *
 * GET /organizations/:orgId/flows/:flowId/triggers
 *
 * The canvas needs this to map a webhook vertex id → its actual triggerId,
 * which is what the public ingress URL (`POST /webhooks/:flowId/:triggerId`)
 * expects. The two ids are distinct: vertexId is the React Flow node id;
 * triggerId is the uuidv7 primary key generated when TriggerSyncService
 * inserts the row on flow Save.
 */
import { useQuery } from '@tanstack/react-query';
import type { Trigger } from '@kineticflux/shared-dto/triggers/trigger.entity';
import { client } from '@/api/client';

export const flowTriggersQueryKey = (orgId: string, flowId: string) =>
  ['flow-triggers', orgId, flowId] as const;

export function useFlowTriggers(orgId: string, flowId: string) {
  return useQuery({
    queryKey: flowTriggersQueryKey(orgId, flowId),
    queryFn: async (): Promise<Trigger[]> => {
      const res = await client.get<Trigger[]>(
        `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/triggers`,
      );
      return res.data;
    },
    enabled: Boolean(orgId && flowId),
  });
}
