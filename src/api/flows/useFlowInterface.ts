import { useQuery } from '@tanstack/react-query';
import type { FlowInterfaceDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { client } from '@/api/client';

export const flowInterfaceQueryKey = (orgId: string, flowId: string) =>
  ['flow', 'interface', orgId, flowId] as const;

export async function getFlowInterface(
  orgId: string,
  flowId: string,
): Promise<FlowInterfaceDTO> {
  const res = await client.get<FlowInterfaceDTO>(
    `/organizations/${orgId}/flows/${flowId}/interface`,
  );
  return res.data;
}

export function useFlowInterface(orgId: string, flowId: string, enabled = true) {
  return useQuery({
    queryKey: flowInterfaceQueryKey(orgId, flowId),
    queryFn: () => getFlowInterface(orgId, flowId),
    enabled: enabled && Boolean(orgId && flowId),
  });
}
