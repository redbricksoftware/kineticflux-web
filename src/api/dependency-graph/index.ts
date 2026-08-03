import type { AtlasPageDTO, DependentFlowDTO, EdgesWithNamesDTO, GraphEdgeDTO, GraphNodeDTO, ReconcileResultDTO } from '@kineticflux/shared-dto/dependency-graph/dependencyGraph.dto';
import type { FlowDependencyEdge } from '@kineticflux/shared-dto/dependency-graph/flowDependencyEdge.entity';
import type { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { client } from '@/api/client';

export type { AtlasPageDTO, DependentFlowDTO, EdgesWithNamesDTO, GraphEdgeDTO, GraphNodeDTO, ReconcileResultDTO, FlowDependencyEdge };

export async function getAtlas(orgId: string, params: { nodeType?: NodeTypeENUM[]; cursor?: string; limit?: number } = {}): Promise<AtlasPageDTO> {
  const res = await client.get<AtlasPageDTO>(`/organizations/${encodeURIComponent(orgId)}/dependency-graph/atlas`, {
    params: {
      nodeType: params.nodeType?.join(','),
      cursor: params.cursor,
      limit: params.limit ?? 100,
    },
  });
  return res.data;
}

export async function getInbound(orgId: string, targetType: NodeTypeENUM, targetId: string): Promise<EdgesWithNamesDTO> {
  const res = await client.get<EdgesWithNamesDTO>(`/organizations/${encodeURIComponent(orgId)}/dependency-graph/inbound`, { params: { targetType, targetId } });
  return res.data;
}

export async function getOutbound(orgId: string, sourceType: NodeTypeENUM, sourceId: string): Promise<EdgesWithNamesDTO> {
  const res = await client.get<EdgesWithNamesDTO>(`/organizations/${encodeURIComponent(orgId)}/dependency-graph/outbound`, { params: { sourceType, sourceId } });
  return res.data;
}

export async function reconcileOrg(orgId: string): Promise<ReconcileResultDTO> {
  const res = await client.post<ReconcileResultDTO>(`/organizations/${encodeURIComponent(orgId)}/dependency-graph/reconcile`);
  return res.data;
}

export async function getConnectorInstanceDependents(orgId: string, id: string): Promise<DependentFlowDTO[]> {
  const res = await client.get<DependentFlowDTO[]>(`/organizations/${encodeURIComponent(orgId)}/connectors/${encodeURIComponent(id)}/dependents`);
  return res.data;
}

export async function getSecretRefDependents(orgId: string, id: string): Promise<DependentFlowDTO[]> {
  const res = await client.get<DependentFlowDTO[]>(`/organizations/${encodeURIComponent(orgId)}/secret-refs/${encodeURIComponent(id)}/dependents`);
  return res.data;
}
