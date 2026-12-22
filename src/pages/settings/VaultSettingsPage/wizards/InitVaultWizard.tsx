// web/src/pages/settings/VaultSettingsPage/wizards/InitVaultWizard.tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
  Banner,
  Checkbox,
  Field,
  Label,
} from '@/components/ui';
import { useInitializeVault, type InitVaultBody, type InitVaultResponse } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { TokenInputWithStrengthMeter, type TokenValidity } from '../components/TokenInputWithStrengthMeter';
import { RecoveryShareConfigForm, type RecoveryConfigValue } from '../components/RecoveryShareConfigForm';
import { LeaveGuard } from '../components/LeaveGuard';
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
  // Default (3-of-5) is valid; RecoveryShareConfigForm's onValidityChange keeps this current.
  const [recoveryConfigValid, setRecoveryConfigValid] = useState(true);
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
    // The token is told once: not before it is here, and not before it is saved.
    if (init.isPending || step === 5) return;
    onClose();
  }

  const continueLabel = t('wizard.common.continue');
  const backLabel = t('wizard.common.back');
  const cancelLabel = t('wizard.common.cancel');

  // Step 5 has no footer (OneTimeSecretsDisplay manages its own Done button)
  const footer = step === 5 ? <></> : (
    <>
      {step === 1 && (
        <>
          <CancelButton onClick={onClose}>{cancelLabel}</CancelButton>
          <PrimaryButton onClick={() => setStep(2)}>{continueLabel}</PrimaryButton>
        </>
      )}
      {step === 2 && (
        <>
          <SecondaryButton onClick={() => setStep(1)}>{backLabel}</SecondaryButton>
          <PrimaryButton
            disabled={tokenSource === 'supplied' && !tokenValidity.valid}
            onClick={() => setStep(3)}
          >
            {continueLabel}
          </PrimaryButton>
        </>
      )}
      {step === 3 && (
        <>
          <SecondaryButton onClick={() => setStep(2)}>{backLabel}</SecondaryButton>
          <PrimaryButton
            disabled={recoveryEnabled && !recoveryConfigValid}
            onClick={() => setStep(4)}
          >
            {continueLabel}
          </PrimaryButton>
        </>
      )}
      {step === 4 && (
        <>
          <SecondaryButton disabled={init.isPending} onClick={() => setStep(3)}>{backLabel}</SecondaryButton>
          <PrimaryButton
            disabled={init.isPending}
            onClick={() => { void submit(); }}
          >
            {t('wizard.init.cta.initialize')}
          </PrimaryButton>
        </>
      )}
    </>
  );

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t('wizard.init.title')}
      footer={footer}
    >
      <div className="space-y-3">
        {topError && (
          <Banner intent="danger" role="alert">
            {topError}
          </Banner>
        )}

        {/* Step 1 — Intro */}
        {step === 1 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.init.step1.title')}</p>
            <p className="text-sm">{t('wizard.init.step1.body')}</p>
          </>
        )}

        {/* Step 2 — Token source */}
        {step === 2 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.init.step2.title')}</p>
            <label className="flex items-center gap-2 text-sm">
              {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
              <input
                type="radio"
                name="tokenSource"
                checked={tokenSource === 'generated'}
                onChange={() => setTokenSource('generated')}
              />
              {t('wizard.init.step2.useGenerated')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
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
          </>
        )}

        {/* Step 3 — Recovery */}
        {step === 3 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.init.step3.title')}</p>
            <Field className="flex items-center gap-2">
              <Checkbox
                checked={recoveryEnabled}
                onChange={(checked) => setRecoveryEnabled(checked)}
              />
              <Label>{t('wizard.init.step3.toggle')}</Label>
            </Field>
            {recoveryEnabled ? (
              <RecoveryShareConfigForm value={recovery} onChange={setRecovery} onValidityChange={setRecoveryConfigValid} />
            ) : (
              <Banner intent="warning">
                {t('wizard.init.step3.warning')}
              </Banner>
            )}
          </>
        )}

        {/* Step 4 — Confirm */}
        {step === 4 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.init.step4.title')}</p>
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
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                <LeaveGuard question={t('oneTime.beforeUnload')} />
                {t('wizard.common.dontClose')}
              </div>
            )}
          </>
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
      </div>
    </FormDialog>
  );
}
