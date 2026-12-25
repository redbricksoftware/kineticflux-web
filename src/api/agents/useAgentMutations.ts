import { useInvalidatingMutation } from '@/api/lib/queryFactories';
import {
  createAgent,
  regenerateRegistrationToken,
  rotateSessionToken,
  revokeAgent,
  deleteAgent,
} from './index';
import type { CreateAgentDto } from './index';
import { agentsQueryKey } from './useAgents';

export function useCreateAgent(orgId: string) {
  return useInvalidatingMutation((body: CreateAgentDto) => createAgent(orgId, body), {
    invalidateKeys: [agentsQueryKey(orgId)],
  });
}

export function useRegenerateRegistrationToken(orgId: string) {
  return useInvalidatingMutation((agentId: string) => regenerateRegistrationToken(orgId, agentId), {
    invalidateKeys: [agentsQueryKey(orgId)],
  });
}

export function useRotateSessionToken(orgId: string) {
  return useInvalidatingMutation((agentId: string) => rotateSessionToken(orgId, agentId), {
    invalidateKeys: [agentsQueryKey(orgId)],
  });
}

export function useRevokeAgent(orgId: string) {
  return useInvalidatingMutation((agentId: string) => revokeAgent(orgId, agentId), {
    invalidateKeys: [agentsQueryKey(orgId)],
  });
}

export function useDeleteAgent(orgId: string) {
  return useInvalidatingMutation((agentId: string) => deleteAgent(orgId, agentId), {
    invalidateKeys: [agentsQueryKey(orgId)],
  });
}
