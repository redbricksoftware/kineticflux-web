import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { client } from '@/api/client';

export async function getFlow(orgId: string, flowId: string): Promise<Flow> {
  const res = await client.get<Flow>(`/organizations/${orgId}/flows/${flowId}`);
  return res.data;
}
