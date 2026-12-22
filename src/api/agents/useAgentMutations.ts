import { useMutation, useQueryClient } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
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
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (body: CreateAgentDto) => createAgent(orgId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: agentsQueryKey(orgId) });
    },
  });
}

export function useRegenerateRegistrationToken(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (agentId: string) =>
      regenerateRegistrationToken(orgId, agentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: agentsQueryKey(orgId) });
    },
  });
}

export function useRotateSessionToken(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (agentId: string) => rotateSessionToken(orgId, agentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: agentsQueryKey(orgId) });
    },
  });
}

export function useRevokeAgent(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (agentId: string) => revokeAgent(orgId, agentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: agentsQueryKey(orgId) });
    },
  });
}

export function useDeleteAgent(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (agentId: string) => deleteAgent(orgId, agentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: agentsQueryKey(orgId) });
    },
  });
}
