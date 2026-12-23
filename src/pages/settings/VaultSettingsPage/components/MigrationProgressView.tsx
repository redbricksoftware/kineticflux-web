import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVaultEventSource, type VaultSSEEvent } from '@/api/vaultEvents';
import { useVaultOperationPoller } from '../hooks/useVaultOperationPoller';
import type { VaultStatusView } from '@/api/orgVault';
import { NoNewsNotice } from './NoNewsNotice';

interface Props {
  orgId: string;
  operationId: string;
  /** `failed`: how many secrets svc could not migrate. They stay as they were. */
  onCompleted: (failed: number) => void;
  onFailed: (error: string) => void;
  /** The user closes the dialog because nothing was heard for a while. */
  onLeave: () => void;
}

export function MigrationProgressView({ orgId, operationId, onCompleted, onFailed, onLeave }: Props) {
  const { t } = useTranslation('vault');
  const [migrated, setMigrated] = useState(0);
  const [total, setTotal] = useState(0);
  const [news, setNews] = useState(0);
  const pendingRef = useRef<number | null>(null);

  // Flipping this to false causes the poller's useEffect dep [orgId, enabled]
  // to change → the effect cleanup runs → clearInterval fires → no post-terminal
  // polling. A useState (not a ref) is required so the dep actually changes.
  const [pollerActive, setPollerActive] = useState(true);

  // Guard: once resolved (SSE fast-path or poll backstop), suppress duplicate
  // calls from the other path arriving late.
  const resolvedRef = useRef(false);

  const safeOnCompleted = useCallback((failed = 0) => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    setPollerActive(false); // proactively stop the interval before unmount
    onCompleted(failed);
  }, [onCompleted]);

  const handleEvent = useCallback((event: VaultSSEEvent) => {
    if (event.operationId !== operationId) return;
    setNews((n) => n + 1);

    switch (event.type) {
      case 'migration.started':
        setTotal(event.total as number);
        break;
      case 'migration.progress':
        setMigrated(event.migrated as number);
        setTotal(event.total as number);
        break;
      case 'migration.completed':
        safeOnCompleted(typeof event.failed === 'number' ? event.failed : 0);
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
    (status: VaultStatusView) => {
      // Fewer left: it is still going, also when no event arrives.
      if (pendingRef.current !== null && pendingRef.current !== status.migrationPendingCount) setNews((n) => n + 1);
      pendingRef.current = status.migrationPendingCount;
      return status.migrationPendingCount === 0;
    },
    [],
  );
  useVaultOperationPoller({
    orgId,
    enabled: pollerActive,
    isCompleted: isMigrationComplete,
    onCompleted: safeOnCompleted,
  });

  // The start is told before anyone can listen: the first news is often the progress.
  const started = total > 0;
  const pct = total > 0 ? Math.round((migrated / total) * 100) : 0;

  return (
    <div className="space-y-3 py-4">
      <h3 className="text-sm font-semibold">{t('wizard.migrate.progress.title')}</h3>
      <p className="text-xs text-muted-fg">{t('wizard.migrate.progress.description')}</p>

      {started && (
        <>
          <div className="h-2 w-full rounded-full bg-muted">
            <div
              className="h-2 rounded-full bg-fg transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-muted-fg">
            {t('wizard.migrate.progress.counter', { migrated, total, pct })}
          </p>
        </>
      )}

      {!started && (
        <div className="text-xs text-muted-fg">{t('wizard.common.dontClose')}</div>
      )}
      <NoNewsNotice news={news} text={t('wizard.migrate.progress.noNews')} onLeave={onLeave} />
    </div>
  );
}
