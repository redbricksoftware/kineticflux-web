import { useOrgQuery } from '@/api/lib/queryFactories';
import { listMcpServers, getMcpServer, listEligibleFlows, listMcpClients } from './index';

export const mcpServersQueryKey = (orgId: string) => ['mcp-servers', orgId] as const;
export const mcpServerQueryKey = (orgId: string, mcpServerId: string) =>
  [...mcpServersQueryKey(orgId), mcpServerId] as const;
export const mcpServerEligibleFlowsQueryKey = (orgId: string, mcpServerId: string) =>
  [...mcpServerQueryKey(orgId, mcpServerId), 'eligible-flows'] as const;
export const mcpServerClientsQueryKey = (orgId: string, mcpServerId: string) =>
  [...mcpServerQueryKey(orgId, mcpServerId), 'clients'] as const;

export function useMcpServers(orgId: string) {
  return useOrgQuery(orgId, mcpServersQueryKey(orgId), () => listMcpServers(orgId));
}

export function useMcpServer(orgId: string, mcpServerId: string) {
  return useOrgQuery(orgId, mcpServerQueryKey(orgId, mcpServerId), () => getMcpServer(orgId, mcpServerId), {
    enabled: Boolean(mcpServerId),
  });
}

export function useEligibleFlows(orgId: string, mcpServerId: string) {
  return useOrgQuery(
    orgId,
    mcpServerEligibleFlowsQueryKey(orgId, mcpServerId),
    () => listEligibleFlows(orgId, mcpServerId),
    { enabled: Boolean(mcpServerId) },
  );
}

export function useMcpClients(orgId: string, mcpServerId: string) {
  return useOrgQuery(
    orgId,
    mcpServerClientsQueryKey(orgId, mcpServerId),
    () => listMcpClients(orgId, mcpServerId),
    { enabled: Boolean(mcpServerId) },
  );
}
