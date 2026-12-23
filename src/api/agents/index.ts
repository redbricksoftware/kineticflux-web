import { client } from '@/api/client';

export interface AgentResponseDto {
  agentId: string;
  organizationId: string;
  name: string;
  description?: string | null;
  status: string;
  /** Holds a live connection now. Absent from an older svc, and when svc cannot tell. */
  connected?: boolean;
  lastConnectedAt?: string | null;
  lastConnectedFromIp?: string | null;
  lastDisconnectedAt?: string | null;
  runsMaxConcurrent: number;
  egressIpAllowlist?: string[] | null;
  createdDate: string;
  updatedDate: string;
  /** "SHA256:…", as the CLI shows it; null without a key. Absent from an older svc. */
  keyFingerprint?: string | null;
  keyEnrolledAt?: string | null;
}

export interface AgentRegistrationResponseDto {
  agentId: string;
  registrationToken: string;
  registrationTokenExpiresAt: string;
  cliCommand: string;
}

export interface CreateAgentDto {
  name: string;
  description?: string;
  egressIpAllowlist?: string[];
}

// NOTE (web-02-F5): svc GET /organizations/:orgId/agents returns a bare array
// today (not the {items,nextCursor} envelope). Agent count is bounded per org
// by the license model so unbounded growth is not a current concern. If the
// route ever adopts pagination, update this to read the envelope.
export async function listAgents(orgId: string): Promise<AgentResponseDto[]> {
  const res = await client.get<AgentResponseDto[]>(
    `/organizations/${orgId}/agents`,
  );
  return res.data;
}

export async function createAgent(
  orgId: string,
  body: CreateAgentDto,
): Promise<AgentRegistrationResponseDto> {
  const res = await client.post<AgentRegistrationResponseDto>(
    `/organizations/${orgId}/agents`,
    body,
  );
  return res.data;
}

export async function regenerateRegistrationToken(
  orgId: string,
  agentId: string,
): Promise<AgentRegistrationResponseDto> {
  const res = await client.post<AgentRegistrationResponseDto>(
    `/organizations/${orgId}/agents/${agentId}/regenerate-registration-token`,
  );
  return res.data;
}

export async function rotateSessionToken(
  orgId: string,
  agentId: string,
): Promise<{ sessionToken: string }> {
  const res = await client.post<{ sessionToken: string }>(
    `/organizations/${orgId}/agents/${agentId}/rotate-session-token`,
  );
  return res.data;
}

export async function revokeAgent(
  orgId: string,
  agentId: string,
): Promise<void> {
  await client.post(`/organizations/${orgId}/agents/${agentId}/revoke`);
}

export async function deleteAgent(
  orgId: string,
  agentId: string,
): Promise<void> {
  await client.delete(`/organizations/${orgId}/agents/${agentId}`);
}
