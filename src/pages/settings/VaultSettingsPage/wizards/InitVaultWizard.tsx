// web/src/pages/settings/VaultSettingsPage/wizards/InitVaultWizard.tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useInitializeVault, type InitVaultBody, type InitVaultResponse } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { TokenInputWithStrengthMeter, type TokenValidity } from '../components/TokenInputWithStrengthMeter';
import { RecoveryShareConfigForm, type RecoveryConfigValue } from '../components/RecoveryShareConfigForm';
import { OneTimeSecretsDisplay } from '../components/OneTimeSecretsDisplay';

type Step = 1 | 2 | 3 | 4 | 5;

interface Props {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

export function InitVaultWizard({ open, orgId, onClose }: Props) {
  const { t } = useTranslation('vault');
  const init = useInitializeVault(orgId);
  const [step, setStep] = useState<Step>(1);
  const [tokenSource, setTokenSource] = useState<'generated' | 'supplied'>('generated');
  const [token, setToken] = useState('');
  const [tokenValidity, setTokenValidity] = useState<TokenValidity>({ valid: false, length: 0, score: 0 });
  const [recoveryEnabled, setRecoveryEnabled] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryConfigValue>({
    threshold: 3,
    totalShares: 5,
    holderHints: ['', '', '', '', ''],
  });
  const [response, setResponse] = useState<InitVaultResponse | null>(null);
  const [topError, setTopError] = useState<string | null>(null);

  async function submit() {
    setTopError(null);
    try {
      const body: InitVaultBody = {
        orgToken: tokenSource === 'supplied' ? token : undefined,
        recovery: recoveryEnabled
          ? {
              threshold: recovery.threshold,
              totalShares: recovery.totalShares,
              holderHints:
                recovery.holderHints.filter((h) => h.length > 0).length > 0
                  ? recovery.holderHints
                  : undefined,
            }
          : undefined,
      };
      const r = await init.mutateAsync(body);
      setResponse(r);
      const hasOneTime = !!r.generatedToken || (r.recoveryShares && r.recoveryShares.length > 0);
      if (hasOneTime) {
        setStep(5);
      } else {
        useAlertStore.getState().push({ variant: 'success', title: t('wizard.init.toast.success') });
        onClose();
      }
    } catch (err: unknown) {
      const e = err as { response?: { status?: number } };
      const code = e?.response?.status;
      if (code === 409) setTopError(t('wizard.common.errors.alreadyInitialized'));
      else setTopError(t('wizard.common.unexpectedError'));
    }
  }

  function close() {
    if (step === 5) return; // strict ceremony — suppress close
    onClose();
  }

  const continueLabel = t('wizard.common.continue');
  const backLabel = t('wizard.common.back');
  const cancelLabel = t('wizard.common.cancel');

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.init.title')}</DialogTitle>
        </DialogHeader>

        {topError && (
          <div
            role="alert"
            className="mb-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
          >
            {topError}
          </div>
        )}

        {/* Step 1 — Intro */}
        {step === 1 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.init.step1.title')}</h3>
            <p className="text-sm">{t('wizard.init.step1.body')}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {continueLabel}
              </button>
            </div>
          </div>
        )}

        {/* Step 2 — Token source */}
        {step === 2 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.init.step2.title')}</h3>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="tokenSource"
                checked={tokenSource === 'generated'}
                onChange={() => setTokenSource('generated')}
              />
              {t('wizard.init.step2.useGenerated')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="tokenSource"
                checked={tokenSource === 'supplied'}
                onChange={() => setTokenSource('supplied')}
                aria-label={t('wizard.init.step2.useSupplied')}
              />
              {t('wizard.init.step2.useSupplied')}
            </label>
            {tokenSource === 'supplied' && (
              <TokenInputWithStrengthMeter
                value={token}
                onChange={(v, validity) => {
                  setToken(v);
                  setTokenValidity(validity);
                }}
              />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {backLabel}
              </button>
              <button
                type="button"
                disabled={tokenSource === 'supplied' && !tokenValidity.valid}
                onClick={() => setStep(3)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {continueLabel}
              </button>
            </div>
          </div>
        )}

        {/* Step 3 — Recovery */}
        {step === 3 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.init.step3.title')}</h3>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={recoveryEnabled}
                aria-checked={recoveryEnabled}
                onChange={(e) => setRecoveryEnabled(e.target.checked)}
              />
              {t('wizard.init.step3.toggle')}
            </label>
            {recoveryEnabled ? (
              <RecoveryShareConfigForm value={recovery} onChange={setRecovery} />
            ) : (
              <div className="rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs text-yellow-900">
                {t('wizard.init.step3.warning')}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {backLabel}
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {continueLabel}
              </button>
            </div>
          </div>
        )}

        {/* Step 4 — Confirm */}
        {step === 4 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.init.step4.title')}</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>
                {tokenSource === 'generated'
                  ? t('wizard.init.step4.summary.tokenGenerated')
                  : t('wizard.init.step4.summary.tokenSupplied')}
              </li>
              <li>
                {recoveryEnabled
                  ? t('wizard.init.step4.summary.recoveryConfigured', {
                      threshold: recovery.threshold,
                      total: recovery.totalShares,
                    })
                  : t('wizard.init.step4.summary.recoveryNone')}
              </li>
            </ul>
            {init.isPending && (
              <div className="text-xs text-zinc-500">{t('wizard.common.dontClose')}</div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {backLabel}
              </button>
              <button
                type="button"
                disabled={init.isPending}
                onClick={() => { void submit(); }}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {t('wizard.init.cta.initialize')}
              </button>
            </div>
          </div>
        )}

        {/* Step 5 — Strict ceremony (one-time secrets) */}
        {step === 5 && response && (
          <OneTimeSecretsDisplay
            token={response.generatedToken}
            shares={response.recoveryShares ?? []}
            threshold={recoveryEnabled ? recovery.threshold : 0}
            totalShares={recoveryEnabled ? recovery.totalShares : 0}
            holderHints={recoveryEnabled ? recovery.holderHints : []}
            onDone={() => {
              useAlertStore.getState().push({ variant: 'success', title: t('wizard.init.toast.success') });
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
