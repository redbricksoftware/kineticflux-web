import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpStatusOf, serverMessageOf, structuredServerMessageOf } from '@/lib/httpError';
import { vaultTokenErrorOf } from '@/lib/vaultTokenError';
import {
  FormDialog,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
  Input,
  Field,
  Label,
} from '@/components/ui';
import { useResumeRotation, type RotateVaultResponse } from '@/api/orgVault';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useAlertStore } from '@/stores/alertStore';
import { OneTimeSecretsDisplay } from '../components/OneTimeSecretsDisplay';
import { useCheckNewToken } from '../hooks/useCheckNewToken';
import { codeOf, useGiveUpRotation } from '../hooks/useGiveUpRotation';

/** 4 shows what is to be saved. */
type Step = 1 | 2 | 3 | 4;

/** Refusals that say which token is needed. */
const REASON_KEYS: Record<string, string> = {
  ROTATION_NEEDS_NEW_TOKEN: 'wizard.resume.errors.needsNew',
  ROTATION_NEEDS_CURRENT_TOKEN: 'wizard.resume.errors.needsCurrent',
  RECOVERY_IN_PROGRESS: 'wizard.resume.errors.recovery',
};

interface Props {
  open: boolean;
  orgId: string;
  /** How many recovery shares open the vault. 0 without shares. */
  threshold: number;
  onClose: () => void;
}

export function ResumeRotationWizard({ open, orgId, threshold, onClose }: Props) {
  const { t } = useTranslation('vault');
  const resume = useResumeRotation(orgId);
  const { giveUp, error: giveUpError, isPending: givingUp } = useGiveUpRotation(orgId);
  const [step, setStep] = useState<Step>(1);
  const [currentToken, setCurrentToken] = useState('');
  const [newToken, setNewToken] = useState('');
  const [currentTokenError, setCurrentTokenError] = useState(false);
  const [newTokenError, setNewTokenError] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  // The rotation may have ended with a new token that was not seen.
  const [answerLost, setAnswerLost] = useState(false);
  const [asksToLeave, setAsksToLeave] = useState(false);
  const [toSave, setToSave] = useState<RotateVaultResponse | null>(null);
  const newTokenCheck = useCheckNewToken(orgId);

  function succeed() {
    useAlertStore.getState().push({ variant: 'success', title: t('wizard.resume.toast.success') });
    onClose();
  }

  async function submit() {
    setCurrentTokenError(false);
    setNewTokenError(false);
    setReason(null);
    setStep(3);
    try {
      const done = await resume.mutateAsync({ currentToken: currentToken || undefined, newToken: newToken || undefined });
      // The earlier recovery shares are void now, so the new ones have to be shown too.
      if (!done.generatedToken && !done.newShares?.length) return succeed();
      setToSave(done);
      setStep(4);
      return;
    } catch (err: unknown) {
      // svc answers 422 to either token; only the new one is named. A body with a code is about something else.
      if (serverMessageOf(err) === 'NEWTOKEN_MISMATCH') {
        setNewTokenError(true);
      } else if (httpStatusOf(err) === 422 && !structuredServerMessageOf(err)) {
        setCurrentTokenError(true);
      } else if ((httpStatusOf(err) ?? 500) >= 500) {
        setAnswerLost(true);
        setReason(t('wizard.resume.errors.answerLost'));
      } else if (serverMessageOf(err) === 'ROTATION_IN_PROGRESS') {
        setReason(t('wizard.common.errors.rotationInProgress'));
      } else if (serverMessageOf(err) === 'NO_ROTATION_IN_PROGRESS') {
        setReason(t(answerLost ? 'wizard.resume.errors.tooLate' : 'wizard.resume.errors.noRotation'));
        setAnswerLost(false);
      } else {
        const key = REASON_KEYS[codeOf(err) ?? ''];
        setReason(key ? t(key) : vaultTokenErrorOf(err, t));
      }
      setStep(1);
    }
  }

  function close() {
    if (step === 3 || step === 4 || givingUp) return;
    if (answerLost) setAsksToLeave(true);
    else onClose();
  }

  const footer = (
    <>
      {step === 1 && (
        <>
          <CancelButton onClick={close}>{t('wizard.common.cancel')}</CancelButton>
          <PrimaryButton
            disabled={(!currentToken && !newToken) || givingUp}
            onClick={() => setStep(2)}
          >
            {t('wizard.common.continue')}
          </PrimaryButton>
        </>
      )}
      {step === 2 && (
        <>
          <SecondaryButton onClick={() => setStep(1)}>{t('wizard.common.back')}</SecondaryButton>
          <PrimaryButton onClick={submit}>{t('wizard.resume.cta')}</PrimaryButton>
        </>
      )}
      {(step === 3 || step === 4) && <></>}
    </>
  );

  return (
    <FormDialog open={open} onClose={close} title={t('wizard.resume.title')} footer={footer}>
      <div className="space-y-3">
        {step === 1 && (
          <>
            <p className="text-sm">{t('wizard.resume.body')}</p>
            {reason && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{reason}</div>}
            <Field>
              <Label>{t('wizard.resume.currentLabel')}</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={currentToken}
                onChange={(e) => setCurrentToken(e.target.value)}
                aria-label={t('wizard.resume.currentLabel')}
              />
            </Field>
            {currentTokenError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400">
                {t('wizard.resume.currentMismatch')}
              </div>
            )}
            <Field>
              <Label>{t('wizard.resume.newLabel')}</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={newToken}
                onChange={(e) => setNewToken(e.target.value)}
                aria-label={t('wizard.resume.newLabel')}
              />
            </Field>
            {newTokenError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400">
                {t('wizard.common.errors.newTokenMismatch')}
              </div>
            )}
            <div className="space-y-1 border-t border-border pt-3">
              <p className="text-xs text-muted-fg">{t('wizard.giveUp.help')}</p>
              {giveUpError && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{giveUpError}</div>}
              <SecondaryButton
                type="button"
                disabled={!currentToken || givingUp}
                onClick={() => { void giveUp(currentToken).then((problem) => { if (!problem) onClose(); }); }}
              >
                {t('wizard.giveUp.cta')}
              </SecondaryButton>
            </div>
          </>
        )}

        {step === 2 && (
          <p className="text-sm">{t('wizard.common.confirm')}?</p>
        )}

        {step === 4 && toSave && (
          <OneTimeSecretsDisplay
            token={toSave.generatedToken}
            shares={toSave.newShares ?? []}
            threshold={threshold}
            totalShares={toSave.newShares?.length ?? 0}
            holderHints={(toSave.newShares ?? []).map(() => '')}
            notice={[
              newToken && toSave.generatedToken && t('oneTime.notYourToken'),
              t('wizard.resume.saveNotice'),
            ].filter(Boolean).join(' ')}
            retype={toSave.generatedToken ? newTokenCheck : undefined}
            onDone={succeed}
          />
        )}

        <ConfirmDialog
          open={asksToLeave}
          onOpenChange={setAsksToLeave}
          title={t('wizard.resume.leaveTitle')}
          description={t('wizard.recover.leaveLost')}
          confirmLabel={t('wizard.resume.leave')}
          confirmVariant="destructive"
          onConfirm={onClose}
        />

        {step === 3 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.rotate.step5.body')}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('wizard.common.dontClose')}</div>
          </div>
        )}
      </div>
    </FormDialog>
  );
}
