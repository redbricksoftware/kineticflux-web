import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStartImpersonation } from '@/api/platform/useStartImpersonation';

export interface StartImpersonationFormProps {
  open: boolean;
  onClose: () => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function StartImpersonationForm(props: StartImpersonationFormProps) {
  const { t } = useTranslation('platform');
  const [targetUserId, setTargetUserId] = useState('');
  const [targetOrgId, setTargetOrgId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const start = useStartImpersonation();

  const userValid = UUID_RE.test(targetUserId.trim());
  const orgValid = UUID_RE.test(targetOrgId.trim());
  const reasonValid = reason.length >= 10 && reason.length <= 500;
  const canSubmit = userValid && orgValid && reasonValid && !start.isPending;

  if (!props.open) return null;

  async function onSubmit() {
    setError(null);
    try {
      await start.mutateAsync({
        targetUserId: targetUserId.trim(),
        targetOrgId: targetOrgId.trim(),
        reason,
      });
      setTargetUserId('');
      setTargetOrgId('');
      setReason('');
      props.onClose();
      // After impersonation starts, drop the SPA at /home (org-scoped via
      // useActiveOrgId, which now resolves to the target org) and force a
      // reload so every cached query refetches against the impersonated
      // identity. Bug #32.
      window.location.assign('/home');
    } catch (e) {
      const code = (e as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'TARGET_IS_PLATFORM_ADMIN') setError(t('impersonation.errors.targetIsPlatformAdmin'));
      else if (code === 'TARGET_NOT_IN_ORG') setError(t('impersonation.errors.targetNotInOrg'));
      else setError((e as Error).message);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center" onClick={props.onClose}>
      <div className="bg-white max-w-lg w-full rounded-lg shadow-xl p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-2">{t('impersonation.startForm.title')}</h2>
        <p className="text-sm text-gray-600 mb-4">{t('impersonation.startForm.intro')}</p>

        <label className="block text-sm font-medium mb-1">{t('impersonation.startForm.targetUserIdLabel')}</label>
        <input
          className={`w-full border rounded px-2 py-1 text-sm font-mono mb-3 ${targetUserId && !userValid ? 'border-red-500' : ''}`}
          placeholder="00000000-0000-0000-0000-000000000000"
          value={targetUserId}
          onChange={(e) => setTargetUserId(e.target.value)}
        />

        <label className="block text-sm font-medium mb-1">{t('impersonation.startForm.targetOrgIdLabel')}</label>
        <input
          className={`w-full border rounded px-2 py-1 text-sm font-mono mb-3 ${targetOrgId && !orgValid ? 'border-red-500' : ''}`}
          placeholder="00000000-0000-0000-0000-000000000000"
          value={targetOrgId}
          onChange={(e) => setTargetOrgId(e.target.value)}
        />

        <label className="block text-sm font-medium mb-1">{t('impersonation.start.reasonLabel')}</label>
        <textarea
          className="w-full border rounded p-2 text-sm mb-1"
          placeholder={t('impersonation.start.reasonPlaceholder')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={500}
        />
        <div className="text-xs text-gray-500 mb-4">{reason.length}/500</div>

        {error && <div className="text-sm text-red-600 mb-3">{error}</div>}

        <div className="flex justify-end gap-2">
          <button className="px-3 py-1 border rounded" onClick={props.onClose}>
            {t('impersonation.start.cancel')}
          </button>
          <button
            className="px-3 py-1 rounded bg-amber-600 text-white disabled:bg-gray-300"
            disabled={!canSubmit}
            onClick={onSubmit}
          >
            {t('impersonation.start.submit')}
          </button>
        </div>
      </div>
    </div>
  );
}
