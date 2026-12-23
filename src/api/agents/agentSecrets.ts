import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { agentsQueryKey } from './useAgents';

/** The saved secrets that go to on-prem agents (D16). */
export interface AgentSecretDelivery {
  enabled: boolean;
  /** False while this deployment cannot encrypt them for an agent: then it cannot be turned on. */
  available: boolean;
  agentsWithoutKey: { agentId: string; name: string }[];
}

export interface AgentEnrolmentCode {
  agentId: string;
  /** Shown once. */
  enrolmentCode: string;
  enrolmentCodeExpiresAt: string;
  cliCommand: string;
}

export interface DeliveredSecret {
  secretRefId: string;
  /** Null when the secret was deleted. */
  name: string | null;
  firstDeliveredAt: string;
  lastDeliveredAt: string;
  deliveries: number;
  lastFlowRunId: string | null;
}

const base = (orgId: string) => `/organizations/${encodeURIComponent(orgId)}/agents`;
const deliveryKey = (orgId: string) => ['agent-secret-delivery', orgId] as const;

export function useAgentSecretDelivery(orgId: string) {
  return useQuery({
    queryKey: deliveryKey(orgId),
    queryFn: async () => (await client.get<AgentSecretDelivery>(`${base(orgId)}/secret-delivery`)).data,
    enabled: Boolean(orgId),
  });
}

export function useSetAgentSecretDelivery(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (enabled: boolean) => (await client.put<AgentSecretDelivery>(`${base(orgId)}/secret-delivery`, { enabled })).data,
    onSuccess: (answer) => qc.setQueryData(deliveryKey(orgId), answer),
  });
}

/** react-query keeps the answer of a mutation: call `reset()` when the code has been shown, and it is gone (`gcTime`). */
export function useCreateEnrolmentCode(orgId: string) {
  return useMutation({
    gcTime: 0,
    onError: shownByCaller,
    mutationFn: async (agentId: string) => (await client.post<AgentEnrolmentCode>(`${base(orgId)}/${encodeURIComponent(agentId)}/enrolment-code`)).data,
  });
}

export function useRemoveAgentKey(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (agentId: string) => {
      await client.delete(`${base(orgId)}/${encodeURIComponent(agentId)}/key`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: agentsQueryKey(orgId) });
      void qc.invalidateQueries({ queryKey: deliveryKey(orgId) });
    },
  });
}

/** svc still answers for an agent that was deleted. */
export function useDeliveredSecrets(orgId: string, agentId: string | undefined) {
  return useQuery({
    queryKey: ['agent-delivered-secrets', orgId, agentId],
    queryFn: async () => (await client.get<DeliveredSecret[]>(`${base(orgId)}/${encodeURIComponent(agentId!)}/delivered-secrets`)).data,
    enabled: Boolean(orgId && agentId),
    staleTime: 0,
  });
}
