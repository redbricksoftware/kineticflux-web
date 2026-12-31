import { isAxiosError } from 'axios';
import type { DependentFlowDTO } from './index';

export interface InUseConnectorFlowDTO {
  flowId: string;
  flowName: string;
  vertexNames: string[];
}

/** The flows for which svc refused a delete. */
export function dependentFlowsOf(err: unknown): DependentFlowDTO[] | undefined {
  if (!isAxiosError<{ code?: string; dependentFlows?: DependentFlowDTO[] } | undefined>(err)) return undefined;
  const body = err.response?.data;
  return body?.code === 'DEPENDENT_FLOWS_EXIST' ? body.dependentFlows : undefined;
}

/** The flows for which svc refused a connector delete (409 CONNECTOR_INSTANCE_IN_USE). */
export function inUseConnectorFlowsOf(err: unknown): InUseConnectorFlowDTO[] | undefined {
  if (!isAxiosError<{ code?: string; flows?: InUseConnectorFlowDTO[] } | undefined>(err)) return undefined;
  const body = err.response?.data;
  return body?.code === 'CONNECTOR_INSTANCE_IN_USE' && Array.isArray(body.flows) ? body.flows : undefined;
}
