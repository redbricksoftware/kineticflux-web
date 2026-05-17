import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStartImpersonation } from '@/api/platform/useStartImpersonation';

export interface ImpersonationStartDialogProps {
  open: boolean;
  onClose: () => void;
  targetUserId: string;
  targetUserName: string;
  targetUserEmail: string;
  targetOrgId: string;
  targetOrgName: string;
}

export function ImpersonationStartDialog(props: ImpersonationStartDialogProps) {
  const { t } = useTranslation('platform');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState('');
  const start = useStartImpersonation();

  const reasonValid = reason.length >= 10 && reason.length <= 500;
  const confirmValid = confirm.trim() === props.targetOrgName.trim();
  const canSubmit = reasonValid && confirmValid && !start.isPending;

  if (!props.open) return null;

  async function onSubmit() {
    await start.mutateAsync({
      targetUserId: props.targetUserId,
      targetOrgId: props.targetOrgId,
      reason,
    });
    setReason(''); setConfirm('');
    props.onClose();
    window.location.reload();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center" onClick={props.onClose}>
      <div className="bg-white max-w-lg w-full rounded-lg shadow-xl p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold mb-2">{t('impersonation.start.title')}</h2>
        <p className="text-sm mb-3">{t('impersonation.start.headline', { name: props.targetUserName, email: props.targetUserEmail, org: props.targetOrgName })}</p>
        <p className="text-sm text-amber-700 mb-4">{t('impersonation.start.readOnlyNotice')}</p>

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

        <label className="block text-sm font-medium mb-1">{t('impersonation.start.typeToConfirmLabel', { org: props.targetOrgName })}</label>
        <input
          className="w-full border rounded px-2 py-1 text-sm mb-4"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />

        <p className="text-xs text-gray-500 mb-4">{t('impersonation.start.footer')}</p>

        <div className="flex justify-end gap-2">
          <button className="px-3 py-1 border rounded" onClick={props.onClose}>{t('impersonation.start.cancel')}</button>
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
