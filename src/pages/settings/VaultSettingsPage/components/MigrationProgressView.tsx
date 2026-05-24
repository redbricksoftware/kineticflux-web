import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useVaultEventSource, type VaultSSEEvent } from '@/api/vaultEvents';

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
        onCompleted();
        break;
      case 'migration.failed':
        onFailed(event.error as string);
        break;
    }
  }, [operationId, onCompleted, onFailed]);

  useVaultEventSource(orgId, true, handleEvent);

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
