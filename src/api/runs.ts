import { client } from '@/api/client';

export async function cancelRun(orgId: string, flowRunId: string): Promise<void> {
  await client.post(`/organizations/${orgId}/runs/${flowRunId}/cancel`);
}
