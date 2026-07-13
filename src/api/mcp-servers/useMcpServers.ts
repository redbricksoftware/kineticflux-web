import { useQuery } from '@tanstack/react-query';
import { listMcpServers, getMcpServer, listEligibleFlows, listMcpClients } from './index';

export const mcpServersQueryKey = (orgId: string) => ['mcp-servers', orgId] as const;
export const mcpServerQueryKey = (orgId: string, mcpServerId: string) =>
  [...mcpServersQueryKey(orgId), mcpServerId] as const;
export const mcpServerEligibleFlowsQueryKey = (orgId: string, mcpServerId: string) =>
  [...mcpServerQueryKey(orgId, mcpServerId), 'eligible-flows'] as const;
export const mcpServerClientsQueryKey = (orgId: string, mcpServerId: string) =>
  [...mcpServerQueryKey(orgId, mcpServerId), 'clients'] as const;

export function useMcpServers(orgId: string) {
  return useQuery({
    queryKey: mcpServersQueryKey(orgId),
    queryFn: () => listMcpServers(orgId),
    enabled: Boolean(orgId),
  });
}

// Detail/eligible-flows/clients hooks — built now (program D task 12) so
// tasks 13/14 (flow-assignment + client-management detail tabs) reuse them
// without a second api-layer pass. Nested under `mcpServersQueryKey(orgId)`
// so a list-level `invalidateQueries({ queryKey: mcpServersQueryKey(orgId) })`
// also invalidates every detail/eligible-flows/clients cache entry for that
// org (TanStack Query's default partial/prefix key matching).

export function useMcpServer(orgId: string, mcpServerId: string) {
  return useQuery({
    queryKey: mcpServerQueryKey(orgId, mcpServerId),
    queryFn: () => getMcpServer(orgId, mcpServerId),
    enabled: Boolean(orgId) && Boolean(mcpServerId),
  });
}

export function useEligibleFlows(orgId: string, mcpServerId: string) {
  return useQuery({
    queryKey: mcpServerEligibleFlowsQueryKey(orgId, mcpServerId),
    queryFn: () => listEligibleFlows(orgId, mcpServerId),
    enabled: Boolean(orgId) && Boolean(mcpServerId),
  });
}

export function useMcpClients(orgId: string, mcpServerId: string) {
  return useQuery({
    queryKey: mcpServerClientsQueryKey(orgId, mcpServerId),
    queryFn: () => listMcpClients(orgId, mcpServerId),
    enabled: Boolean(orgId) && Boolean(mcpServerId),
  });
}
