import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useResumeRotation } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';

type Step = 1 | 2 | 3;

interface Props {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

export function ResumeRotationWizard({ open, orgId, onClose }: Props) {
  const { t } = useTranslation('vault');
  const resume = useResumeRotation(orgId);
  const [step, setStep] = useState<Step>(1);
  const [currentToken, setCurrentToken] = useState('');
  const [newToken, setNewToken] = useState('');
  const [newTokenError, setNewTokenError] = useState(false);

  async function submit() {
    setNewTokenError(false);
    setStep(3);
    try {
      await resume.mutateAsync({ currentToken, newToken });
      useAlertStore.getState().push({ variant: 'success', title: t('wizard.resume.toast.success') });
      onClose();
    } catch (err: unknown) {
      const e = err as { response?: { status?: number } };
      if (e?.response?.status === 422) {
        setNewTokenError(true);
        setStep(1);
      } else {
        setStep(1);
      }
    }
  }

  function close() {
    if (step === 3) return;
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.resume.title')}</DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm">{t('wizard.resume.body')}</p>
            <label className="block">
              <span className="text-sm font-medium">{t('wizard.resume.currentLabel')}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={currentToken}
                onChange={(e) => setCurrentToken(e.target.value)}
                aria-label={t('wizard.resume.currentLabel')}
                className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">{t('wizard.resume.newLabel')}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={newToken}
                onChange={(e) => setNewToken(e.target.value)}
                aria-label={t('wizard.resume.newLabel')}
                className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
            </label>
            {newTokenError && (
              <div className="text-xs text-red-600">
                {t('wizard.common.errors.newTokenMismatch')}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('wizard.common.cancel')}
              </button>
              <button
                type="button"
                disabled={!currentToken || !newToken}
                onClick={() => setStep(2)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {t('wizard.common.continue')}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-sm">{t('wizard.common.confirm')}?</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('wizard.common.back')}
              </button>
              <button
                type="button"
                onClick={submit}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.resume.cta')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.rotate.step5.body')}</div>
            <div className="text-xs text-zinc-500">{t('wizard.common.dontClose')}</div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
