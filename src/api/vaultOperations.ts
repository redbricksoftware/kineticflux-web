import { useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { httpStatusOf } from '@/lib/httpError';

/** `given_up`: the server that worked on it has stopped, and nobody does now. */
export type VaultOperationStatus = 'running' | 'succeeded' | 'failed' | 'given_up';

export interface VaultOperationError {
  code: string;
  message: string;
  /** The secrets that stopped it. */
  secrets?: { secretRefId: string; name: string; isActive: boolean }[];
}

/** A rotation or migration that svc goes on with after its 202. */
export interface VaultOperation {
  operationId: string;
  kind: 'rotation' | 'migration';
  status: VaultOperationStatus;
  startedAt: string;
  endedAt: string | null;
  /** How many secrets. Final when it has ended; the events tell the progress. */
  done: number;
  failed: number;
  total: number;
  error: VaultOperationError | null;
}

/** Null if svc does not know it: an older svc knows none. */
async function orNull<T>(answer: Promise<T>): Promise<T | null> {
  try {
    return await answer;
  } catch (err) {
    if (httpStatusOf(err) === 404) return null;
    throw err;
  }
}

export const getVaultOperation = (orgId: string, operationId: string): Promise<VaultOperation | null> =>
  orNull(client.get<VaultOperation>(`/organizations/${encodeURIComponent(orgId)}/vault/operations/${encodeURIComponent(operationId)}`).then((res) => res.data));

/** For who does not have the id: the page was loaded again, or the 202 was lost. */
export const getLatestVaultOperation = (orgId: string): Promise<VaultOperation | null> =>
  orNull(client.get<{ operation: VaultOperation | null }>(`/organizations/${encodeURIComponent(orgId)}/vault/operations/latest`).then((res) => res.data.operation));

export const VAULT_OPERATION_KEY = (orgId: string) => ['vault', orgId, 'operation'] as const;

const WHILE_RUNNING_MS = 3_000;

/** The latest operation, asked for often while it runs. Its end changes the status of the vault. */
export function useLatestVaultOperation(orgId: string, enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: VAULT_OPERATION_KEY(orgId),
    queryFn: async () => {
      const before = qc.getQueryData<VaultOperation | null>(VAULT_OPERATION_KEY(orgId));
      const operation = await getLatestVaultOperation(orgId);
      if (before?.status === 'running' && operation?.status !== 'running') void qc.invalidateQueries({ queryKey: ['vault', orgId, 'status'] });
      return operation;
    },
    enabled: enabled && Boolean(orgId),
    refetchInterval: (query) => (query.state.data?.status === 'running' ? WHILE_RUNNING_MS : 60_000),
  });
}
