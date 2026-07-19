import { client } from '@/api/client';
import type { RerunInputModeENUM, RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RunChainEntryDTO } from '@kineticflux/shared-dto/runs/rerunOptions.dto';

export async function cancelRun(orgId: string, flowRunId: string): Promise<void> {
  await client.post(`/organizations/${orgId}/runs/${flowRunId}/cancel`);
}

export async function rerunRun(orgId: string, flowRunId: string, body?: { inputMode?: RerunInputModeENUM; versionMode?: RerunVersionModeENUM }): Promise<{ flowRunId: string }> {
  const res = await client.post<{ flowRunId: string }>(`/organizations/${orgId}/runs/${flowRunId}/rerun`, body);
  return res.data;
}

export async function fetchRunChain(orgId: string, flowRunId: string): Promise<RunChainEntryDTO[]> {
  const res = await client.get<RunChainEntryDTO[]>(`/organizations/${orgId}/runs/${flowRunId}/chain`);
  return res.data;
}
