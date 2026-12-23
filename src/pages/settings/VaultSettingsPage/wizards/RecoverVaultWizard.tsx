import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
} from '@/components/ui';
import { useRecoverVault, type RecoverVaultResponse } from '@/api/orgVault';
import { httpStatusOf, serverMessageOf } from '@/lib/httpError';
import { vaultTokenErrorOf } from '@/lib/vaultTokenError';
import { codeOf } from '../hooks/useGiveUpRotation';
import { useCheckNewToken } from '../hooks/useCheckNewToken';
import { useAlertStore } from '@/stores/alertStore';
import { TokenInputWithStrengthMeter, type TokenValidity } from '../components/TokenInputWithStrengthMeter';
import { ShareCollectorList } from '../components/ShareCollectorList';
import { LeaveGuard } from '../components/LeaveGuard';
import { OneTimeSecretsDisplay } from '../components/OneTimeSecretsDisplay';

type Step = 1 | 2 | 3 | 4 | 5 | 6;

interface Props {
  open: boolean;
  orgId: string;
  minShares: number;
  maxShares: number;
  onClose: () => void;
}

export function RecoverVaultWizard({ open, orgId, minShares, maxShares, onClose }: Props) {
  const { t } = useTranslation('vault');
  const recover = useRecoverVault(orgId);
  const newTokenCheck = useCheckNewToken(orgId);
  const [step, setStep] = useState<Step>(1);
  const [shares, setShares] = useState<string[]>(Array.from({ length: minShares }, () => ''));
  const [newSource, setNewSource] = useState<'generated' | 'supplied'>('generated');
  const [newToken, setNewToken] = useState('');
  const [newValidity, setNewValidity] = useState<TokenValidity>({ valid: false, length: 0, score: 0 });
  const [response, setResponse] = useState<RecoverVaultResponse | null>(null);
  const [sharesError, setSharesError] = useState<string | null>(null);
  const [otherError, setOtherError] = useState<string | null>(null);
  // svc may have changed the token without our seeing the new one. For ten minutes it
  // gives the same answer again, but only to the very same request.
  const [answerLost, setAnswerLost] = useState(false);

  async function submit() {
    setSharesError(null);
    setOtherError(null);
    setStep(5);
    try {
      const filled = shares.filter((s) => s.length > 0);
      const r = await recover.mutateAsync({
        shares: filled,
        newToken: newSource === 'supplied' ? newToken : undefined,
      });
      setResponse(r);
      setStep(6);
    } catch (err) {
      // 422 is svc's answer to shares that do not open the vault, and to nothing else.
      if (httpStatusOf(err) === 422) {
        setSharesError(t(answerLost ? 'wizard.recover.errors.wrongSharesOrTooLate' : 'wizard.recover.errors.wrongShares'));
        setAnswerLost(false);
        setStep(2);
      } else if (isAxiosError(err) && (httpStatusOf(err) ?? 500) >= 500) {
        setAnswerLost(true);
        setStep(4);
      } else {
        if (serverMessageOf(err) === 'ROTATION_IN_PROGRESS') setOtherError(t('wizard.common.errors.rotationInProgress'));
        else if (codeOf(err) === 'ROTATION_NEEDS_CURRENT_TOKEN') setOtherError(t('wizard.recover.errors.needsCurrent'));
        // svc checks the length and the strength of the new token. Without one the shares had the wrong form.
        else if (httpStatusOf(err) === 400) setOtherError(newSource === 'supplied' ? t('wizard.recover.errors.newToken') : t('badRequest', { ns: 'errors' }));
        else setOtherError(vaultTokenErrorOf(err, t));
        setStep(4); // where the same shares can be sent again
      }
    }
  }

  function close() {
    if (step === 5 || step === 6) return;
    if (answerLost && !window.confirm(t('wizard.recover.leaveLost'))) return;
    onClose();
  }

  const hasOwnFooter = step === 5 || step === 6;
  const footer = hasOwnFooter ? <></> : (
    <>
      {step === 1 && (
        <>
          <CancelButton onClick={onClose}>{t('wizard.common.cancel')}</CancelButton>
          <PrimaryButton onClick={() => setStep(2)}>{t('wizard.common.continue')}</PrimaryButton>
        </>
      )}
      {step === 2 && (
        <>
          <SecondaryButton onClick={() => setStep(1)}>{t('wizard.common.back')}</SecondaryButton>
          <PrimaryButton
            disabled={shares.filter(Boolean).length < minShares}
            onClick={() => { setSharesError(null); setStep(3); }}
          >
            {t('wizard.common.continue')}
          </PrimaryButton>
        </>
      )}
      {step === 3 && (
        <>
          <SecondaryButton onClick={() => setStep(2)}>{t('wizard.common.back')}</SecondaryButton>
          <PrimaryButton
            disabled={newSource === 'supplied' && !newValidity.valid}
            onClick={() => setStep(4)}
          >
            {t('wizard.common.continue')}
          </PrimaryButton>
        </>
      )}
      {step === 4 && (
        <>
          {answerLost ? (
            <CancelButton onClick={close}>{t('wizard.common.cancel')}</CancelButton>
          ) : (
            <SecondaryButton onClick={() => { setOtherError(null); setStep(3); }}>{t('wizard.common.back')}</SecondaryButton>
          )}
          <PrimaryButton onClick={submit}>{t(answerLost ? 'wizard.recover.ctaAgain' : 'wizard.recover.cta')}</PrimaryButton>
        </>
      )}
    </>
  );

  return (
    <FormDialog open={open} onClose={close} title={t('wizard.recover.title')} footer={footer}>
      <div className="space-y-3">
        {(step === 5 || answerLost) && step !== 6 && <LeaveGuard question={t('wizard.recover.leaveLost')} />}
        {step === 1 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recover.step1.title')}</p>
            <p className="text-sm">{t('wizard.recover.step1.body')}</p>
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recover.step2.title')}</p>
            <ShareCollectorList
              minShares={minShares}
              maxShares={maxShares}
              value={shares}
              onChange={setShares}
            />
            {sharesError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400">{sharesError}</div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recover.step3.title')}</p>
            <label className="flex items-center gap-2 text-sm">
              {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
              <input
                type="radio"
                checked={newSource === 'generated'}
                onChange={() => setNewSource('generated')}
              />
              {t('wizard.rotate.step3.useGenerated')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
              <input
                type="radio"
                checked={newSource === 'supplied'}
                onChange={() => setNewSource('supplied')}
              />
              {t('wizard.rotate.step3.useSupplied')}
            </label>
            {newSource === 'supplied' && (
              <TokenInputWithStrengthMeter
                value={newToken}
                onChange={(v, val) => {
                  setNewToken(v);
                  setNewValidity(val);
                }}
              />
            )}
          </>
        )}

        {step === 4 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.recover.step4.title')}</p>
            <p className="text-sm">{t('wizard.recover.step4.warning')}</p>
            {(answerLost || otherError) && (
              <div role="alert" className="space-y-1 text-xs text-red-600 dark:text-red-400">
                {otherError && <div>{otherError}</div>}
                {answerLost && <div>{t('wizard.recover.errors.answerLost')}</div>}
              </div>
            )}
          </>
        )}

        {step === 5 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.rotate.step5.body')}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('wizard.common.dontClose')}</div>
          </div>
        )}

        {step === 6 && response && (() => {
          // Recover atomically regenerates fresh shares from the new K_derived
          // (server-side, same threshold/totalShares as before). When present,
          // surface them via OneTimeSecretsDisplay alongside the new token so
          // the user never has to deal with a "no recovery shares" state.
          // Falls back to the old "no shares" notice when the org somehow
          // had no shares configured pre-recover (degenerate case). See meta
          // task #36.
          //
          // web-35-F5: RecoverVaultResponse does not yet return authoritative
          // threshold/totalShares. Use newShares.length as the actual total
          // (the server always regenerates exactly that many shares) and
          // minShares (from GET /vault/status recoveryThreshold) as the
          // threshold. In the rare case where the server regenerated with a
          // different threshold than the cached status value the label can
          // be slightly off — a svc change to include threshold/totalShares
          // in RecoverVaultResponse is the proper fix.
          const newShares = response.newShares ?? [];
          const hasShares = newShares.length > 0;
          // Use actual newShares count as total; minShares is the best
          // threshold proxy we have until the svc DTO is extended.
          const displayTotal = hasShares ? newShares.length : 0;
          const displayThreshold = hasShares ? minShares : 0;
          return (
            <OneTimeSecretsDisplay
              token={response.generatedToken}
              shares={newShares}
              threshold={displayThreshold}
              totalShares={displayTotal}
              holderHints={hasShares ? new Array(newShares.length).fill('') : []}
              notice={[
                newSource === 'supplied' && response.generatedToken && response.generatedToken !== newToken && t('oneTime.notYourToken'),
                !hasShares && t('wizard.recover.warning.noShares'),
              ].filter(Boolean).join(' ')}
              // It also tells svc that the answer arrived and need not be kept any longer.
              retype={newTokenCheck}
              onDone={() => {
                useAlertStore.getState().push({
                  variant: 'success',
                  title: t('wizard.recover.toast.success'),
                });
                onClose();
              }}
            />
          );
        })()}
      </div>
    </FormDialog>
  );
}
