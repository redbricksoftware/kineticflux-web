import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVaultEventSource, type VaultSSEEvent } from '@/api/vaultEvents';
import { useVaultOperationPoller } from '../hooks/useVaultOperationPoller';
import type { VaultStatusView } from '@/api/orgVault';

interface Props {
  orgId: string;
  operationId: string;
  onCompleted: () => void;
  onFailed: (error: string) => void;
}

export function MigrationProgressView({ orgId, operationId, onCompleted, onFailed }: Props) {
  const { t } = useTranslation('vault');
  const [migrated, setMigrated] = useState(0);
  const [total, setTotal] = useState(0);
  const [started, setStarted] = useState(false);

  // Flipping this to false causes the poller's useEffect dep [orgId, enabled]
  // to change → the effect cleanup runs → clearInterval fires → no post-terminal
  // polling. A useState (not a ref) is required so the dep actually changes.
  const [pollerActive, setPollerActive] = useState(true);

  // Guard: once resolved (SSE fast-path or poll backstop), suppress duplicate
  // calls from the other path arriving late.
  const resolvedRef = useRef(false);

  const safeOnCompleted = useCallback(() => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    setPollerActive(false); // proactively stop the interval before unmount
    onCompleted();
  }, [onCompleted]);

  const handleEvent = useCallback((event: VaultSSEEvent) => {
    if (event.operationId !== operationId) return;

    switch (event.type) {
      case 'migration.started':
        setStarted(true);
        setTotal(event.total as number);
        break;
      case 'migration.progress':
        setMigrated(event.migrated as number);
        setTotal(event.total as number);
        break;
      case 'migration.completed':
        safeOnCompleted();
        break;
      case 'migration.failed':
        if (!resolvedRef.current) {
          resolvedRef.current = true;
          onFailed(event.error as string);
        }
        break;
    }
  }, [operationId, safeOnCompleted, onFailed]);

  // SSE fast path — real-time progress events.
  useVaultEventSource(orgId, true, handleEvent);

  // Poll backstop — detects terminal state from authoritative server status,
  // resolves the view even if the terminal SSE event was lost (H50 / web-35-F1).
  const isMigrationComplete = useCallback(
    (status: VaultStatusView) => status.migrationPendingCount === 0,
    [],
  );
  useVaultOperationPoller({
    orgId,
    enabled: pollerActive,
    isCompleted: isMigrationComplete,
    onCompleted: safeOnCompleted,
  });

  const pct = total > 0 ? Math.round((migrated / total) * 100) : 0;

  return (
    <div className="space-y-3 py-4">
      <h3 className="text-sm font-semibold">{t('wizard.migrate.progress.title')}</h3>
      <p className="text-xs text-zinc-500">{t('wizard.migrate.progress.description')}</p>

      {started && (
        <>
          <div className="h-2 w-full rounded-full bg-zinc-100">
            <div
              className="h-2 rounded-full bg-zinc-900 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-zinc-600">
            {t('wizard.migrate.progress.counter', { migrated, total, pct })}
          </p>
        </>
      )}

      {!started && (
        <div className="text-xs text-zinc-500">{t('wizard.common.dontClose')}</div>
      )}
    </div>
  );
}
