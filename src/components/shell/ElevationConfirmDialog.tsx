import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { registerElevationPromptListener } from '@/auth/impersonation/elevationPrompt';
import { setCachedElevationReason } from '@/auth/impersonation/elevationCache';

const REASON_CACHE_TTL_MS = 30_000;

export function ElevationConfirmDialog() {
  const { t } = useTranslation('platform');
  const { data: current } = useImpersonationCurrent();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<string>('');
  const [reason, setReason] = useState('');
  const resolverRef = useRef<((r: string | null) => void) | null>(null);

  useEffect(() => registerElevationPromptListener((req) => {
    if (!req) {
      setOpen(false);
      resolverRef.current = null;
      return;
    }
    setAction(req.actionDescription);
    setReason('');
    setOpen(true);
    resolverRef.current = req.resolve;
  }), []);

  const reasonValid = reason.length >= 10 && reason.length <= 500;

  function cancel() {
    resolverRef.current?.(null);
    setOpen(false);
  }
  function submit() {
    if (!reasonValid) return;
    setCachedElevationReason(reason, REASON_CACHE_TTL_MS);
    resolverRef.current?.(reason);
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center" onClick={cancel}>
      <div className="bg-white max-w-lg w-full rounded-lg shadow-xl p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-2">{t('impersonation.elevation.title')}</h2>
        {current && (
          <p className="text-sm mb-3">{t('impersonation.elevation.context', { name: current.targetUser.name, org: current.targetOrg.name })}</p>
        )}
        <div className="mb-2">
          <div className="text-xs uppercase text-gray-500">{t('impersonation.elevation.actionLabel')}</div>
          <div className="font-mono text-sm">{action}</div>
        </div>
        {current && (
          <p className="text-xs text-gray-600 mb-3">{t('impersonation.elevation.explainer', { name: current.targetUser.name })}</p>
        )}
        <label className="block text-sm font-medium mb-1">{t('impersonation.elevation.reasonLabel')}</label>
        <textarea
          className="w-full border rounded p-2 text-sm"
          placeholder={t('impersonation.elevation.reasonPlaceholder')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={500}
          autoFocus
        />
        <div className="text-xs text-gray-500 mb-4">{reason.length}/500</div>
        <div className="flex justify-end gap-2">
          <button className="px-3 py-1 border rounded" onClick={cancel}>{t('impersonation.elevation.cancel')}</button>
          <button
            className="px-3 py-1 rounded bg-amber-600 text-white disabled:bg-gray-300"
            disabled={!reasonValid}
            onClick={submit}
          >
            {t('impersonation.elevation.submit')}
          </button>
        </div>
      </div>
    </div>
  );
}
