import { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useVaultEventSource, type VaultSSEEvent } from '@/api/vaultEvents';
import { useVaultOperationPoller } from '../hooks/useVaultOperationPoller';
import type { VaultStatusView } from '@/api/orgVault';

interface Props {
  orgId: string;
  operationId: string;
  /**
   * Called when the rotation SSE stream signals completion (or the poll
   * backstop detects it). Note: SSE strips `shares` from every
   * `rotation.completed` event (svc VaultEventBusService.stripShareData), so
   * no share material is available here — the caller must have already saved
   * shares from the rotate-preview HTTP response. (web-35-F2)
   */
  onCompleted: () => void;
  onFailed: (error: string) => void;
}

export function RotationProgressView({ orgId, operationId, onCompleted, onFailed }: Props) {
  const { t } = useTranslation('vault');
  const [rewrapped, setRewrapped] = useState(0);
  const [total, setTotal] = useState(0);
  const [started, setStarted] = useState(false);

  // Flipping this to false causes the poller's useEffect dep [orgId, enabled]
  // to change → the effect cleanup runs → clearInterval fires → no post-terminal
  // polling. A useState (not a ref) is required so the dep actually changes.
  const [pollerActive, setPollerActive] = useState(true);

  // Guard: once resolved (SSE fast-path or poll backstop), suppress duplicate
  // calls from the other path arriving late.
  const resolvedRef = useRef(false);

  const handleEvent = useCallback((event: VaultSSEEvent) => {
    if (event.operationId !== operationId) return;

    switch (event.type) {
      case 'rotation.started':
        setStarted(true);
        setTotal(event.total as number);
        break;
      case 'rotation.progress':
        setRewrapped(event.rewrapped as number);
        setTotal(event.total as number);
        break;
      case 'rotation.completed':
        if (!resolvedRef.current) {
          resolvedRef.current = true;
          setPollerActive(false); // proactively stop the interval before unmount
          // SSE strips `shares` from this event by design — no share data here.
          onCompleted();
        }
        break;
      case 'rotation.failed':
        if (!resolvedRef.current) {
          resolvedRef.current = true;
          setPollerActive(false); // proactively stop the interval before unmount
          onFailed(event.error as string);
        }
        break;
    }
  }, [operationId, onCompleted, onFailed]);

  // SSE fast path — real-time progress events.
  useVaultEventSource(orgId, true, handleEvent);

  // Poll backstop — detects terminal state from authoritative server status,
  // resolves the view even if the terminal SSE event was lost (H50 / web-35-F1).
  // When the poll fires, pendingKekVersion is null meaning rotation finished.
  // The SSE `rotation.completed` event carries shares/threshold/totalShares
  // metadata; the poll path cannot retrieve those, so it calls onCompleted({})
  // which the wizard handles gracefully (no step-8 share display, which is
  // correct — the user already saved the shares from the preview step).
  const isRotationComplete = useCallback(
    (status: VaultStatusView) => status.pendingKekVersion === null,
    [],
  );
  const handlePollCompleted = useCallback(() => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    setPollerActive(false); // proactively stop the interval before unmount
    onCompleted();
  }, [onCompleted]);

  useVaultOperationPoller({
    orgId,
    enabled: pollerActive,
    isCompleted: isRotationComplete,
    onCompleted: handlePollCompleted,
  });

  const pct = total > 0 ? Math.round((rewrapped / total) * 100) : 0;

  return (
    <div className="space-y-3 py-4">
      <h3 className="text-sm font-semibold">{t('wizard.rotate.progress.title')}</h3>
      <p className="text-xs text-zinc-500">{t('wizard.rotate.progress.description')}</p>

      {started && (
        <>
          <div className="h-2 w-full rounded-full bg-zinc-100">
            <div
              className="h-2 rounded-full bg-zinc-900 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-zinc-600">
            {t('wizard.rotate.progress.counter', { rewrapped, total, pct })}
          </p>
        </>
      )}

      {!started && (
        <div className="text-xs text-zinc-500">{t('wizard.common.dontClose')}</div>
      )}
    </div>
  );
}
