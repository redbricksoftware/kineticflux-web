import { client } from '@/api/client';

export async function cancelRun(orgId: string, flowRunId: string): Promise<void> {
  await client.post(`/organizations/${orgId}/runs/${flowRunId}/cancel`);
}

export async function rerunRun(
  orgId: string,
  flowRunId: string,
): Promise<{ flowRunId: string }> {
  const res = await client.post<{ flowRunId: string }>(
    `/organizations/${orgId}/runs/${flowRunId}/rerun`,
  );
  return res.data;
}
