/**
 * How a rotation or migration ended, also when its last SSE event was missed: the
 * operationId is only known after the POST, so the event can come before anyone listens
 * (H50 / web-35-F1, web-059-05, web-060-03). SSE stays the fast path.
 *
 * svc keeps the result by operationId. An older svc does not (404): then only the
 * status of the vault can tell, and only that the operation succeeded.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { TFunction } from 'i18next';
import { client } from '@/api/client';
import type { VaultStatusView } from '@/api/orgVault';
import { getVaultOperation, type VaultOperationError } from '@/api/vaultOperations';

/** How often to poll (ms). The operations take seconds to minutes. */
const POLL_INTERVAL_MS = 3_000;

export type VaultOperationEnd =
  | { outcome: 'succeeded' }
  | { outcome: 'failed'; failed: number; error: VaultOperationError | null }
  /** The server that worked on it stopped. */
  | { outcome: 'stopped' };

const ERROR_KEYS: Readonly<Record<string, string>> = {
  VAULT_LOCKED: 'operation.error.vaultLocked',
  VAULT_UNREACHABLE: 'operation.error.vaultUnreachable',
  INTERNAL_ERROR: 'operation.error.internal',
};

/** Why it failed, in the language of the user if we have words for it. */
export function vaultOperationErrorText(error: VaultOperationError | null, t: TFunction): string {
  if (!error) return t('wizard.common.unexpectedError', { ns: 'vault' });
  if (error.code === 'SECRET_UNREADABLE' && error.secrets?.length) {
    return t('operation.error.secretUnreadable', { ns: 'vault', names: error.secrets.map((s) => s.name).join(', ') });
  }
  return Object.hasOwn(ERROR_KEYS, error.code) ? t(ERROR_KEYS[error.code]!, { ns: 'vault' }) : error.message;
}

export interface UseVaultOperationPollerOptions {
  orgId: string;
  operationId: string;
  /** Set false once it has ended, to stop asking. */
  enabled: boolean;
  /** Whether the status of the vault shows that the operation succeeded. */
  isCompleted: (status: VaultStatusView) => boolean;
  /** At most once. */
  onEnd: (end: VaultOperationEnd) => void;
  /** svc says that it is still being worked on. */
  onRunning: () => void;
}

/** Asks at once and then at an interval. Returns the question itself, to ask it sooner. */
export function useVaultOperationPoller(options: UseVaultOperationPollerOptions): () => Promise<void> {
  const { orgId, operationId, enabled } = options;
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });
  const ended = useRef(false);
  /** svc does not keep results: no need to ask it every time. */
  const older = useRef(false);

  const ask = useCallback(async () => {
    if (ended.current || !orgId) return;
    const end = (how: VaultOperationEnd) => {
      if (ended.current) return;
      ended.current = true;
      latest.current.onEnd(how);
    };
    try {
      const operation = older.current ? null : await getVaultOperation(orgId, operationId);
      if (operation === null) older.current = true;
      else if (operation.status === 'running') return ended.current ? undefined : latest.current.onRunning();
      else if (operation.status === 'succeeded') return end({ outcome: 'succeeded' });
      else if (operation.status === 'failed') return end({ outcome: 'failed', failed: operation.failed, error: operation.error });

      const { data } = await client.get<VaultStatusView>(`/organizations/${orgId}/vault/status`);
      if (ended.current) return;
      if (latest.current.isCompleted(data)) end({ outcome: 'succeeded' });
      else if (operation) end({ outcome: 'stopped' });
    } catch {
      // Asked again at the next tick.
    }
  }, [orgId, operationId]);

  useEffect(() => {
    if (!enabled) {
      ended.current = true;
      return;
    }
    ended.current = false;
    void ask();
    const id = setInterval(() => { void ask(); }, POLL_INTERVAL_MS);
    return () => {
      ended.current = true;
      clearInterval(id);
    };
  }, [ask, enabled]);

  return ask;
}
