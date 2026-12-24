import type { CatalogConnectorDTO } from '@kineticflux/shared-dto/connectors/connector.dto';
import type {
  ConnectorInstanceRowDTO,
  CreateConnectorInstanceDTO,
  UpdateConnectorInstanceDTO,
} from '@kineticflux/shared-dto/connectors/connectorInstance.dto';
import type {
  PreviewConnectorTestDTO,
  PreviewConnectorTestResultDTO,
} from '@kineticflux/shared-dto/connectors/connectorPreviewTest.dto';
import type {
  ConnectorInstanceUsageDTO,
  ConnectorInstanceUsageFlowDTO,
} from '@kineticflux/shared-dto/connectors/connectorInstanceUsage.dto';
import type { CredentialSchemaDTO } from '@kineticflux/shared-dto/connectors/credential-schema.dto';
import type {
  CredentialTestResponseDTO,
} from '@kineticflux/shared-dto/connectors/credential-test.dto';
import { client } from '@/api/client';

export type { CatalogConnectorDTO };
export type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO };
export type { PreviewConnectorTestDTO, PreviewConnectorTestResultDTO };
export type { ConnectorInstanceUsageDTO, ConnectorInstanceUsageFlowDTO };
export type { CredentialSchemaDTO, CredentialTestResponseDTO };

export async function listCatalog(): Promise<CatalogConnectorDTO[]> {
  const res = await client.get<CatalogConnectorDTO[]>('/connectors');
  return res.data;
}

export async function listConnectorInstances(orgId: string): Promise<ConnectorInstanceRowDTO[]> {
  const res = await client.get<ConnectorInstanceRowDTO[]>(`/organizations/${orgId}/connectors`);
  return res.data;
}

export async function getConnectorInstance(
  orgId: string,
  connectorInstanceId: string,
): Promise<ConnectorInstanceRowDTO> {
  const res = await client.get<ConnectorInstanceRowDTO>(
    `/organizations/${orgId}/connectors/${connectorInstanceId}`,
  );
  return res.data;
}

export async function createConnectorInstance(
  orgId: string,
  body: CreateConnectorInstanceDTO,
): Promise<ConnectorInstanceRowDTO> {
  const res = await client.post<ConnectorInstanceRowDTO>(
    `/organizations/${orgId}/connectors`,
    body,
  );
  return res.data;
}

export async function updateConnectorInstance(
  orgId: string,
  connectorInstanceId: string,
  body: UpdateConnectorInstanceDTO,
): Promise<ConnectorInstanceRowDTO> {
  const res = await client.patch<ConnectorInstanceRowDTO>(
    `/organizations/${orgId}/connectors/${connectorInstanceId}`,
    body,
  );
  return res.data;
}

export async function deleteConnectorInstance(
  orgId: string,
  connectorInstanceId: string,
  options?: { force?: boolean },
): Promise<void> {
  await client.delete(`/organizations/${orgId}/connectors/${connectorInstanceId}`, {
    params: options?.force ? { force: 'true' } : undefined,
  });
}

export async function previewConnectorTest(
  orgId: string,
  body: PreviewConnectorTestDTO,
): Promise<PreviewConnectorTestResultDTO> {
  const res = await client.post<PreviewConnectorTestResultDTO>(
    `/organizations/${orgId}/connectors/instances/preview-test`,
    body,
  );
  return res.data;
}

export async function listConnectorInstanceUsage(
  orgId: string,
  ids?: ReadonlyArray<string>,
): Promise<ConnectorInstanceUsageDTO[]> {
  const params = ids && ids.length > 0 ? { ids: ids.join(',') } : undefined;
  const res = await client.get<ConnectorInstanceUsageDTO[]>(
    `/organizations/${orgId}/connectors/instances/usage`,
    { params },
  );
  return res.data;
}

export async function getSlackOauthStatus(orgId: string): Promise<{ configured: boolean }> {
  const res = await client.get<{ configured: boolean }>(
    `/organizations/${orgId}/connectors/slack/oauth/status`,
  );
  return res.data;
}

export async function startSlackOauth(orgId: string, renews?: string): Promise<{ authorizeUrl: string }> {
  const res = await client.post<{ authorizeUrl: string }>(
    `/organizations/${orgId}/connectors/slack/oauth/start`,
    renews && { connectorInstanceId: renews },
  );
  return res.data;
}

export async function getZendeskOauthStatus(orgId: string): Promise<{ configured: boolean }> {
  const res = await client.get<{ configured: boolean }>(
    `/organizations/${orgId}/connectors/zendesk/oauth/status`,
  );
  return res.data;
}

export async function startZendeskOauth(
  orgId: string,
  subdomain: string,
  renews?: string,
): Promise<{ authorizeUrl: string }> {
  const res = await client.post<{ authorizeUrl: string }>(
    `/organizations/${orgId}/connectors/zendesk/oauth/start`,
    { subdomain, ...(renews && { connectorInstanceId: renews }) },
  );
  return res.data;
}

export async function getGoogleOauthStatus(orgId: string): Promise<{ configured: boolean }> {
  const res = await client.get<{ configured: boolean }>(
    `/organizations/${orgId}/connectors/google/oauth/status`,
  );
  return res.data;
}

export async function startGoogleOauth(orgId: string, renews?: string): Promise<{ authorizeUrl: string }> {
  const res = await client.post<{ authorizeUrl: string }>(
    `/organizations/${orgId}/connectors/google/oauth/start`,
    renews && { connectorInstanceId: renews },
  );
  return res.data;
}

export async function fetchCredentialSchema(vendor: string): Promise<CredentialSchemaDTO> {
  // vendor is an enum-like slug (no path-unsafe chars today) — encodeURIComponent for consistency
  const res = await client.get<CredentialSchemaDTO>(`/connectors/${encodeURIComponent(vendor)}/credential-schema`);
  return res.data;
}

export async function testCredentials(
  orgId: string,
  vendor: string,
  fields: Record<string, string | number>,
): Promise<CredentialTestResponseDTO> {
  const res = await client.post<CredentialTestResponseDTO>(
    `/organizations/${orgId}/connectors/${encodeURIComponent(vendor)}/credential-test`,
    { fields },
  );
  return res.data;
}

/**
 * Instance-scoped credential test (edit-mode / vault-merge path — bug #21).
 *
 * Loads the stored vault for the instance, merges the caller-supplied `fields`
 * patch on top (empty patch = test exactly what is stored), validates the merged
 * shape, then calls the runner test adapter. This is the path the canvas auth
 * modal uses in edit mode so users don't have to re-type every secret field.
 *
 * Response shape is identical to `testCredentials`.
 */
export async function testCredentialsForInstance(
  orgId: string,
  vendor: string,
  instanceId: string,
  fields: Record<string, string | number>,
): Promise<CredentialTestResponseDTO> {
  const res = await client.post<CredentialTestResponseDTO>(
    `/organizations/${orgId}/connectors/${encodeURIComponent(vendor)}/instances/${encodeURIComponent(instanceId)}/credential-test`,
    { fields },
  );
  return res.data;
}

export async function updateConnectorInstanceForVendor(
  orgId: string,
  vendor: string,
  instanceId: string,
  patch: UpdateConnectorInstanceDTO,
): Promise<ConnectorInstanceRowDTO> {
  const res = await client.patch<ConnectorInstanceRowDTO>(
    `/organizations/${orgId}/connectors/${encodeURIComponent(vendor)}/instances/${encodeURIComponent(instanceId)}`,
    patch,
  );
  return res.data;
}
