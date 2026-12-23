import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVaultEventSource, type VaultSSEEvent } from '@/api/vaultEvents';
import { useVaultOperationPoller, vaultOperationErrorText, type VaultOperationEnd } from '../hooks/useVaultOperationPoller';
import { NoNewsNotice } from './NoNewsNotice';

interface Props {
  orgId: string;
  operationId: string;
  /**
   * Called when the rotation SSE stream signals completion (or svc says so
   * when asked). Note: SSE strips `shares` from every
   * `rotation.completed` event (svc VaultEventBusService.stripShareData), so
   * no share material is available here — the caller must have already saved
   * shares from the rotate-preview HTTP response. (web-35-F2)
   */
  onCompleted: () => void;
  onFailed: (error: string) => void;
  /** The user closes the dialog because nothing was heard for a while. */
  onLeave: () => void;
}

export function RotationProgressView({ orgId, operationId, onCompleted, onFailed, onLeave }: Props) {
  const { t } = useTranslation('vault');
  const [rewrapped, setRewrapped] = useState(0);
  const [total, setTotal] = useState(0);
  const [news, setNews] = useState(0);

  const [ended, setEnded] = useState(false);
  const endedRef = useRef(false);
  /** From the event or from the question, whichever is first. */
  const finish = useCallback((end: VaultOperationEnd) => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEnded(true);
    if (end.outcome === 'succeeded') onCompleted();
    else onFailed(end.outcome === 'stopped' ? t('wizard.rotate.stopped') : vaultOperationErrorText(end.error, t));
  }, [onCompleted, onFailed, t]);

  const ask = useVaultOperationPoller({
    orgId,
    operationId,
    enabled: !ended,
    isCompleted: (status) => status.pendingKekVersion === null,
    onEnd: finish,
    onRunning: () => setNews((n) => n + 1),
  });

  const handleEvent = useCallback((event: VaultSSEEvent) => {
    if (event.operationId !== operationId) return;
    setNews((n) => n + 1);

    switch (event.type) {
      case 'rotation.started':
        setTotal(event.total as number);
        break;
      case 'rotation.progress':
        setRewrapped(event.rewrapped as number);
        setTotal(event.total as number);
        break;
      case 'rotation.completed':
        // SSE strips `shares` from this event by design — no share data here.
        finish({ outcome: 'succeeded' });
        break;
      case 'rotation.failed':
        // The kept result says why in more than the English text of the event.
        void ask().then(() => finish({ outcome: 'failed', failed: 0, error: { code: '', message: event.error as string } }));
        break;
    }
  }, [operationId, ask, finish]);

  // SSE fast path — real-time progress events.
  useVaultEventSource(orgId, true, handleEvent);

  // The start is told before anyone can listen: the first news is often the progress.
  const started = total > 0;
  const pct = total > 0 ? Math.round((rewrapped / total) * 100) : 0;

  return (
    <div className="space-y-3 py-4">
      <h3 className="text-sm font-semibold">{t('wizard.rotate.progress.title')}</h3>
      <p className="text-xs text-muted-fg">{t('wizard.rotate.progress.description')}</p>

      {started && (
        <>
          <div className="h-2 w-full rounded-full bg-muted">
            <div
              className="h-2 rounded-full bg-fg transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-muted-fg">
            {t('wizard.rotate.progress.counter', { rewrapped, total, pct })}
          </p>
        </>
      )}

      {!started && (
        <div className="text-xs text-muted-fg">{t('wizard.common.dontClose')}</div>
      )}
      <NoNewsNotice news={news} text={t('wizard.rotate.progress.noNews')} onLeave={onLeave} />
    </div>
  );
}
