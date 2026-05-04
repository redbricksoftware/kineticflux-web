import type { Flow, UpdateFlowDTO } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { client } from '@/api/client';

export async function getFlow(orgId: string, flowId: string): Promise<Flow> {
  const res = await client.get<Flow>(`/organizations/${orgId}/flows/${flowId}`);
  return res.data;
}

export async function patchFlow(
  orgId: string,
  flowId: string,
  patch: UpdateFlowDTO,
): Promise<Flow> {
  const res = await client.patch<Flow>(`/organizations/${orgId}/flows/${flowId}`, patch);
  return res.data;
}

export type { Flow, UpdateFlowDTO };
