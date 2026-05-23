import type { AtlasPageDTO, DependentFlowDTO, EdgesWithNamesDTO, GraphEdgeDTO, GraphNodeDTO, ReconcileResultDTO } from '@kineticflux/shared-dto/dist/dependency-graph/dependencyGraph.dto';
import type { FlowDependencyEdge } from '@kineticflux/shared-dto/dist/dependency-graph/flowDependencyEdge.entity';
import type { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';
import { client } from '@/api/client';

export type { AtlasPageDTO, DependentFlowDTO, EdgesWithNamesDTO, GraphEdgeDTO, GraphNodeDTO, ReconcileResultDTO, FlowDependencyEdge };

export async function getAtlas(orgId: string, params: { nodeType?: NodeTypeENUM[]; cursor?: string; limit?: number } = {}): Promise<AtlasPageDTO> {
  const res = await client.get<AtlasPageDTO>(`/organizations/${orgId}/dependency-graph/atlas`, {
    params: {
      nodeType: params.nodeType?.join(','),
      cursor: params.cursor,
      limit: params.limit ?? 100,
    },
  });
  return res.data;
}

export async function getInbound(orgId: string, targetType: NodeTypeENUM, targetId: string): Promise<EdgesWithNamesDTO> {
  const res = await client.get<EdgesWithNamesDTO>(`/organizations/${orgId}/dependency-graph/inbound`, { params: { targetType, targetId } });
  return res.data;
}

export async function getOutbound(orgId: string, sourceType: NodeTypeENUM, sourceId: string): Promise<EdgesWithNamesDTO> {
  const res = await client.get<EdgesWithNamesDTO>(`/organizations/${orgId}/dependency-graph/outbound`, { params: { sourceType, sourceId } });
  return res.data;
}

export async function reconcileOrg(orgId: string): Promise<ReconcileResultDTO> {
  const res = await client.post<ReconcileResultDTO>(`/organizations/${orgId}/dependency-graph/reconcile`);
  return res.data;
}

export async function getConnectorInstanceDependents(orgId: string, id: string): Promise<DependentFlowDTO[]> {
  const res = await client.get<DependentFlowDTO[]>(`/organizations/${orgId}/connectors/${id}/dependents`);
  return res.data;
}

export async function getSecretRefDependents(orgId: string, id: string): Promise<DependentFlowDTO[]> {
  const res = await client.get<DependentFlowDTO[]>(`/organizations/${orgId}/secret-refs/${id}/dependents`);
  return res.data;
}
