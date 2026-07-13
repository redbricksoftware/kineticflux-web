import { client } from '@/api/client';

// Response DTOs come straight from shared-dto (program D, task 2) — these are
// plain `export declare class` shapes in the compiled `.d.ts` (no decorators
// survive TS emit), so a type-only import here never pulls @nestjs/swagger or
// any other Nest package into the browser bundle. See CLAUDE.md's web
// shared-dto import-discipline rule + the precedent already in this codebase
// (e.g. `@kineticflux/shared-dto/cost/cost-estimate.dto`).
export type {
  McpServerResponseDTO,
  McpServerToolPreviewDTO,
  McpServerFlowAssignmentDTO,
  EligibleFlowDTO,
  McpClientResponseDTO,
  McpClientSecretRevealDTO,
} from '@kineticflux/shared-dto/mcp-server/dto/mcpServerResponse.dto';
export type { CreateMcpServerDTO } from '@kineticflux/shared-dto/mcp-server/dto/createMcpServer.dto';
export type { UpdateMcpServerDTO } from '@kineticflux/shared-dto/mcp-server/dto/updateMcpServer.dto';
export type { UpsertMcpServerFlowDTO } from '@kineticflux/shared-dto/mcp-server/dto/upsertMcpServerFlow.dto';
export type { CreateMcpClientDTO } from '@kineticflux/shared-dto/mcp-server/dto/createMcpClient.dto';

import type {
  McpServerResponseDTO,
  McpServerToolPreviewDTO,
  McpServerFlowAssignmentDTO,
  EligibleFlowDTO,
  McpClientResponseDTO,
  McpClientSecretRevealDTO,
} from '@kineticflux/shared-dto/mcp-server/dto/mcpServerResponse.dto';
import type { CreateMcpServerDTO } from '@kineticflux/shared-dto/mcp-server/dto/createMcpServer.dto';
import type { UpdateMcpServerDTO } from '@kineticflux/shared-dto/mcp-server/dto/updateMcpServer.dto';
import type { UpsertMcpServerFlowDTO } from '@kineticflux/shared-dto/mcp-server/dto/upsertMcpServerFlow.dto';
import type { CreateMcpClientDTO } from '@kineticflux/shared-dto/mcp-server/dto/createMcpClient.dto';

// svc's `GET /:id` (McpServerManagementService.findDetail) returns the list
// DTO plus a live toolset preview. `McpServerDetailDTO` itself is a
// svc-local interface (McpServerResponseDTO & { tools }), not exported from
// shared-dto, so it is declared here — the closest web analogue of the
// AgentsPage api layer's locally-declared response shapes.
export interface McpServerDetailResponseDTO extends McpServerResponseDTO {
  tools: McpServerToolPreviewDTO[];
}

export async function listMcpServers(orgId: string): Promise<McpServerResponseDTO[]> {
  const res = await client.get<McpServerResponseDTO[]>(
    `/organizations/${orgId}/mcp-servers`,
  );
  return res.data;
}

export async function createMcpServer(
  orgId: string,
  body: CreateMcpServerDTO,
): Promise<McpServerResponseDTO> {
  const res = await client.post<McpServerResponseDTO>(
    `/organizations/${orgId}/mcp-servers`,
    body,
  );
  return res.data;
}

export async function getMcpServer(
  orgId: string,
  mcpServerId: string,
): Promise<McpServerDetailResponseDTO> {
  const res = await client.get<McpServerDetailResponseDTO>(
    `/organizations/${orgId}/mcp-servers/${mcpServerId}`,
  );
  return res.data;
}

export async function updateMcpServer(
  orgId: string,
  mcpServerId: string,
  body: UpdateMcpServerDTO,
): Promise<McpServerResponseDTO> {
  const res = await client.patch<McpServerResponseDTO>(
    `/organizations/${orgId}/mcp-servers/${mcpServerId}`,
    body,
  );
  return res.data;
}

export async function deleteMcpServer(orgId: string, mcpServerId: string): Promise<void> {
  await client.delete(`/organizations/${orgId}/mcp-servers/${mcpServerId}`);
}

export async function listEligibleFlows(
  orgId: string,
  mcpServerId: string,
): Promise<EligibleFlowDTO[]> {
  const res = await client.get<EligibleFlowDTO[]>(
    `/organizations/${orgId}/mcp-servers/${mcpServerId}/eligible-flows`,
  );
  return res.data;
}

export async function assignFlow(
  orgId: string,
  mcpServerId: string,
  flowId: string,
  body: UpsertMcpServerFlowDTO,
): Promise<McpServerFlowAssignmentDTO> {
  const res = await client.put<McpServerFlowAssignmentDTO>(
    `/organizations/${orgId}/mcp-servers/${mcpServerId}/flows/${flowId}`,
    body,
  );
  return res.data;
}

export async function removeFlow(
  orgId: string,
  mcpServerId: string,
  flowId: string,
): Promise<void> {
  await client.delete(`/organizations/${orgId}/mcp-servers/${mcpServerId}/flows/${flowId}`);
}

export async function mintMcpClient(
  orgId: string,
  mcpServerId: string,
  body: CreateMcpClientDTO,
): Promise<McpClientSecretRevealDTO> {
  const res = await client.post<McpClientSecretRevealDTO>(
    `/organizations/${orgId}/mcp-servers/${mcpServerId}/clients`,
    body,
  );
  return res.data;
}

export async function listMcpClients(
  orgId: string,
  mcpServerId: string,
): Promise<McpClientResponseDTO[]> {
  const res = await client.get<McpClientResponseDTO[]>(
    `/organizations/${orgId}/mcp-servers/${mcpServerId}/clients`,
  );
  return res.data;
}

export async function revokeMcpClient(
  orgId: string,
  mcpServerId: string,
  clientId: string,
): Promise<void> {
  await client.delete(`/organizations/${orgId}/mcp-servers/${mcpServerId}/clients/${clientId}`);
}
