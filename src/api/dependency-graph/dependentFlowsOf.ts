import { isAxiosError } from 'axios';
import type { DependentFlowDTO } from './index';

/** The flows for which svc refused a delete. */
export function dependentFlowsOf(err: unknown): DependentFlowDTO[] | undefined {
  if (!isAxiosError<{ code?: string; dependentFlows?: DependentFlowDTO[] } | undefined>(err)) return undefined;
  const body = err.response?.data;
  return body?.code === 'DEPENDENT_FLOWS_EXIST' ? body.dependentFlows : undefined;
}
