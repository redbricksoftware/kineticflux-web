import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVaultEventSource, type VaultSSEEvent } from '@/api/vaultEvents';
import { useVaultOperationPoller, vaultOperationErrorText, type VaultOperationEnd } from '../hooks/useVaultOperationPoller';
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

  const [ended, setEnded] = useState(false);
  const endedRef = useRef(false);
  /** From the event or from the question, whichever is first. */
  const finish = useCallback((end: VaultOperationEnd) => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEnded(true);
    if (end.outcome === 'succeeded') onCompleted(0);
    else if (end.outcome === 'stopped') onFailed(t('wizard.migrate.stopped'));
    // It went through all of them, but some could not be migrated.
    else if (end.failed > 0 && end.error?.code === 'MIGRATION_INCOMPLETE') onCompleted(end.failed);
    else onFailed(vaultOperationErrorText(end.error, t));
  }, [onCompleted, onFailed, t]);

  const ask = useVaultOperationPoller({
    orgId,
    operationId,
    enabled: !ended,
    isCompleted: (status) => {
      // Fewer left: it is still going, also when no event arrives.
      if (pendingRef.current !== null && pendingRef.current !== status.migrationPendingCount) setNews((n) => n + 1);
      pendingRef.current = status.migrationPendingCount;
      return status.migrationPendingCount === 0;
    },
    onEnd: finish,
    onRunning: () => setNews((n) => n + 1),
  });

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
      case 'migration.completed': {
        const failed = typeof event.failed === 'number' ? event.failed : 0;
        finish(failed > 0 ? { outcome: 'failed', failed, error: { code: 'MIGRATION_INCOMPLETE', message: '' } } : { outcome: 'succeeded' });
        break;
      }
      case 'migration.failed':
        // The kept result says why in more than the English text of the event.
        void ask().then(() => finish({ outcome: 'failed', failed: 0, error: { code: '', message: event.error as string } }));
        break;
    }
  }, [operationId, ask, finish]);

  // SSE fast path — real-time progress events.
  useVaultEventSource(orgId, true, handleEvent);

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
