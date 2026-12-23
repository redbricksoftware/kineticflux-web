import type { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';

export interface SecretRefSummary {
  secretRefId: string;
  name: string;
  kind: SecretKindENUM;
  vaultPath: string;
  isActive: boolean;
  createdAt: string | null;
  /** False if svc refuses it in a flow: it belongs to a connection, Assist or billing. An older svc does not say. */
  bindable?: boolean;
  /** Whether it may go to an on-prem agent, for the steps of its runs (D16). An older svc does not say. */
  allowedOnAgents?: boolean;
}

export async function listSecretRefs(orgId: string, kind?: SecretKindENUM): Promise<SecretRefSummary[]> {
  const res = await client.get<SecretRefSummary[]>(
    `/organizations/${encodeURIComponent(orgId)}/secret-refs`,
    { params: kind ? { kind } : undefined },
  );
  return res.data;
}

/** `allowedOnAgents` only when it is true: an older svc refuses a field that it does not know. */
export interface NewSecretRef {
  name: string;
  kind: SecretKindENUM;
  value: string;
  allowedOnAgents?: true;
}

export async function createSecretRef(
  orgId: string,
  body: NewSecretRef,
): Promise<SecretRefSummary> {
  const res = await client.post<SecretRefSummary>(`/organizations/${encodeURIComponent(orgId)}/secret-refs`, body);
  return res.data;
}

export async function setSecretRefAllowedOnAgents(orgId: string, secretRefId: string, allowedOnAgents: boolean): Promise<void> {
  await client.put(`/organizations/${encodeURIComponent(orgId)}/secret-refs/${encodeURIComponent(secretRefId)}/allowed-on-agents`, { allowedOnAgents });
}

export async function deleteSecretRef(
  orgId: string,
  secretRefId: string,
  options?: { force?: boolean },
): Promise<void> {
  await client.delete(`/organizations/${encodeURIComponent(orgId)}/secret-refs/${encodeURIComponent(secretRefId)}`, {
    params: options?.force ? { force: 'true' } : undefined,
  });
}
