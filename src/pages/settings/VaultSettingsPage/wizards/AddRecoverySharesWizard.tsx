import { vaultTokenErrorOf } from '@/lib/vaultTokenError';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
  Banner,
  Input,
  Field,
  Label,
} from '@/components/ui';
import { useAddRecoveryShares } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { ADD_SHARE_LIMITS, MIN_ORG_TOKEN_LENGTH } from '../vaultConstants';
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
  // Default (3-of-5) is valid; RecoveryShareConfigForm's onValidityChange keeps this current.
  const [configValid, setConfigValid] = useState(true);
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
      if (!res.shares || res.shares.length === 0) {
        // Defensive: the endpoint should always return shares. Advancing to
        // step 5 with none would strand the user — OneTimeSecretsDisplay
        // renders null (no Done button) and close() is blocked on step 5.
        // Treat it as a failure and keep the user on a step they can leave.
        setConfirmError(t('wizard.common.unexpectedError'));
        setStep(3);
        return;
      }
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
        setConfirmError(status === undefined || status >= 500 ? t('wizard.recoveryShares.errors.answerLost') : vaultTokenErrorOf(err, t));
        setStep(3);
      }
    }
  }

  function close() {
    // Block close while network call is in flight or secrets are being displayed
    if (step === 4 || step === 5) return;
    onClose();
  }

  const hasOwnFooter = step === 4 || step === 5;
  const footer = hasOwnFooter ? <></> : (
    <>
      {step === 1 && (
        <>
          <CancelButton onClick={onClose}>{t('wizard.common.cancel')}</CancelButton>
          <PrimaryButton
            disabled={orgToken.length < MIN_ORG_TOKEN_LENGTH}
            onClick={() => setStep(2)}
          >
            {t('wizard.common.continue')}
          </PrimaryButton>
        </>
      )}
      {step === 2 && (
        <>
          <SecondaryButton onClick={() => setStep(1)}>{t('wizard.common.back')}</SecondaryButton>
          <PrimaryButton disabled={!configValid} onClick={() => setStep(3)}>{t('wizard.common.continue')}</PrimaryButton>
        </>
      )}
      {step === 3 && (
        <>
          <SecondaryButton onClick={() => setStep(2)}>{t('wizard.common.back')}</SecondaryButton>
          <PrimaryButton onClick={runMutation}>{t('wizard.recoveryShares.cta.confirm')}</PrimaryButton>
        </>
      )}
    </>
  );

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t('wizard.recoveryShares.title')}
      footer={footer}
    >
      <div className="space-y-3">
        {step === 1 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recoveryShares.step1.title')}</p>
            <Field>
              <Label>{t('wizard.recoveryShares.step1.tokenLabel')}</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={orgToken}
                onChange={(e) => {
                  setOrgToken(e.target.value);
                  setCanaryError(false);
                  setConflictError(false);
                }}
                aria-label={t('wizard.recoveryShares.step1.tokenLabel')}
              />
            </Field>
            {canaryError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400">
                {t('wizard.common.errors.canaryMismatch')}
              </div>
            )}
            {conflictError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400">
                {t('wizard.recoveryShares.errors.conflict')}
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recoveryShares.step2.title')}</p>
            <RecoveryShareConfigForm limits={ADD_SHARE_LIMITS} value={shareConfig} onChange={setShareConfig} onValidityChange={setConfigValid} />
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recoveryShares.step3.title')}</p>
            <p className="text-sm">
              {t('wizard.recoveryShares.step3.body', {
                threshold: shareConfig.threshold,
                totalShares: shareConfig.totalShares,
              })}
            </p>
            {confirmError && (
              <Banner intent="danger" role="alert">{confirmError}</Banner>
            )}
          </>
        )}

        {step === 4 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.recoveryShares.step4.body')}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('wizard.common.dontClose')}</div>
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
      </div>
    </FormDialog>
  );
}
