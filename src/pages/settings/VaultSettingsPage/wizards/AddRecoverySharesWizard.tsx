import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAddRecoveryShares } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { RecoveryShareConfigForm, type RecoveryConfigValue } from '../components/RecoveryShareConfigForm';
import { OneTimeSecretsDisplay } from '../components/OneTimeSecretsDisplay';

// Steps:
//   1 — Collect org token (password input)
//   2 — Configure share parameters (threshold, totalShares, holderHints)
//   3 — Confirmation
//   4 — Spinner while POST is in flight
//   5 — OneTimeSecretsDisplay with returned shares
type Step = 1 | 2 | 3 | 4 | 5;

interface Props {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

export function AddRecoverySharesWizard({ open, orgId, onClose }: Props) {
  const { t } = useTranslation('vault');
  const addRecoveryShares = useAddRecoveryShares(orgId);

  const [step, setStep] = useState<Step>(1);
  const [orgToken, setOrgToken] = useState('');
  const [canaryError, setCanaryError] = useState(false);
  const [conflictError, setConflictError] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [shareConfig, setShareConfig] = useState<RecoveryConfigValue>({
    threshold: 3,
    totalShares: 5,
    holderHints: ['', '', '', '', ''],
  });
  const [result, setResult] = useState<{ shares: string[]; threshold: number; totalShares: number } | null>(null);

  async function runMutation() {
    setConfirmError(null);
    setStep(4);
    try {
      const res = await addRecoveryShares.mutateAsync({
        orgToken,
        threshold: shareConfig.threshold,
        totalShares: shareConfig.totalShares,
        holderHints: shareConfig.holderHints,
      });
      setResult(res);
      setStep(5);
    } catch (err: unknown) {
      const e = err as { response?: { status?: number } };
      const status = e?.response?.status;
      if (status === 403) {
        setCanaryError(true);
        setConflictError(false);
        setStep(1);
      } else if (status === 409) {
        setConflictError(true);
        setCanaryError(false);
        setStep(1);
      } else {
        setConfirmError(t('wizard.common.unexpectedError'));
        setStep(3);
      }
    }
  }

  function close() {
    // Block close while network call is in flight or secrets are being displayed
    if (step === 4 || step === 5) return;
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.recoveryShares.title')}</DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.recoveryShares.step1.title')}</h3>
            <label className="block">
              <span className="text-sm font-medium">
                {t('wizard.recoveryShares.step1.tokenLabel')}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={orgToken}
                onChange={(e) => {
                  setOrgToken(e.target.value);
                  setCanaryError(false);
                  setConflictError(false);
                }}
                aria-label={t('wizard.recoveryShares.step1.tokenLabel')}
                className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
            </label>
            {canaryError && (
              <div className="text-xs text-red-600">
                {t('wizard.common.errors.canaryMismatch')}
              </div>
            )}
            {conflictError && (
              <div className="text-xs text-red-600">
                {t('wizard.recoveryShares.errors.conflict')}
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
                disabled={orgToken.length < 32}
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
            <h3 className="text-sm font-semibold">{t('wizard.recoveryShares.step2.title')}</h3>
            <RecoveryShareConfigForm value={shareConfig} onChange={setShareConfig} />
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
                onClick={() => setStep(3)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.common.continue')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.recoveryShares.step3.title')}</h3>
            <p className="text-sm">
              {t('wizard.recoveryShares.step3.body', {
                threshold: shareConfig.threshold,
                totalShares: shareConfig.totalShares,
              })}
            </p>
            {confirmError && (
              <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">
                {confirmError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('wizard.common.back')}
              </button>
              <button
                type="button"
                onClick={runMutation}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.recoveryShares.cta.confirm')}
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.recoveryShares.step4.body')}</div>
            <div className="text-xs text-zinc-500">{t('wizard.common.dontClose')}</div>
          </div>
        )}

        {step === 5 && result && (
          <OneTimeSecretsDisplay
            shares={result.shares}
            threshold={result.threshold}
            totalShares={result.totalShares}
            holderHints={shareConfig.holderHints}
            onDone={() => {
              useAlertStore.getState().push({ variant: 'success', title: t('wizard.recoveryShares.toast.success') });
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
