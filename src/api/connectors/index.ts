import type { CatalogConnectorDTO } from '@kineticflux/shared-dto/dist/connectors/connector.dto';
import type {
  ConnectorInstanceRowDTO,
  CreateConnectorInstanceDTO,
  UpdateConnectorInstanceDTO,
} from '@kineticflux/shared-dto/dist/connectors/connectorInstance.dto';
import type {
  PreviewConnectorTestDTO,
  PreviewConnectorTestResultDTO,
} from '@kineticflux/shared-dto/dist/connectors/connectorPreviewTest.dto';
import type {
  ConnectorInstanceUsageDTO,
  ConnectorInstanceUsageFlowDTO,
} from '@kineticflux/shared-dto/dist/connectors/connectorInstanceUsage.dto';
import { client } from '@/api/client';

export type { CatalogConnectorDTO };
export type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO };
export type { PreviewConnectorTestDTO, PreviewConnectorTestResultDTO };
export type { ConnectorInstanceUsageDTO, ConnectorInstanceUsageFlowDTO };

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
): Promise<void> {
  await client.delete(`/organizations/${orgId}/connectors/${connectorInstanceId}`);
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

export async function startSlackOauth(orgId: string): Promise<{ authorizeUrl: string }> {
  const res = await client.post<{ authorizeUrl: string }>(
    `/organizations/${orgId}/connectors/slack/oauth/start`,
  );
  return res.data;
}

export async function getGoogleOauthStatus(orgId: string): Promise<{ configured: boolean }> {
  const res = await client.get<{ configured: boolean }>(
    `/organizations/${orgId}/connectors/google/oauth/status`,
  );
  return res.data;
}

export async function startGoogleOauth(orgId: string): Promise<{ authorizeUrl: string }> {
  const res = await client.post<{ authorizeUrl: string }>(
    `/organizations/${orgId}/connectors/google/oauth/start`,
  );
  return res.data;
}
