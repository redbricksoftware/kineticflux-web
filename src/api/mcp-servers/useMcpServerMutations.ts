import { useMutation, useQueryClient } from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import {
  createMcpServer,
  updateMcpServer,
  deleteMcpServer,
  assignFlow,
  removeFlow,
  mintMcpClient,
  revokeMcpClient,
} from './index';
import type {
  CreateMcpServerDTO,
  UpdateMcpServerDTO,
  UpsertMcpServerFlowDTO,
  CreateMcpClientDTO,
} from './index';
import { mcpServersQueryKey } from './useMcpServers';

export function useCreateMcpServer(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (body: CreateMcpServerDTO) => createMcpServer(orgId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}

export function useUpdateMcpServer(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ mcpServerId, body }: { mcpServerId: string; body: UpdateMcpServerDTO }) =>
      updateMcpServer(orgId, mcpServerId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}

export function useDeleteMcpServer(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: (mcpServerId: string) => deleteMcpServer(orgId, mcpServerId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}

// Flow-assignment + client-mint/revoke mutations — built now (program D task
// 12) so tasks 13/14 reuse them. Each still only needs to invalidate the
// list-level key: TanStack Query's default partial-match invalidation also
// covers the nested detail/eligible-flows/clients query keys (see
// useMcpServers.ts).

export function useAssignFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({
      mcpServerId,
      flowId,
      body,
    }: {
      mcpServerId: string;
      flowId: string;
      body: UpsertMcpServerFlowDTO;
    }) => assignFlow(orgId, mcpServerId, flowId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}

export function useRemoveFlow(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ mcpServerId, flowId }: { mcpServerId: string; flowId: string }) =>
      removeFlow(orgId, mcpServerId, flowId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}

export function useMintMcpClient(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ mcpServerId, body }: { mcpServerId: string; body: CreateMcpClientDTO }) =>
      mintMcpClient(orgId, mcpServerId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}

export function useRevokeMcpClient(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ mcpServerId, clientId }: { mcpServerId: string; clientId: string }) =>
      revokeMcpClient(orgId, mcpServerId, clientId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: mcpServersQueryKey(orgId) });
    },
  });
}
