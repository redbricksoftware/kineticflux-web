import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messageFor } from '@/lib/httpError';
import {
  FormDialog,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
  Input,
  Field,
  Label,
} from '@/components/ui';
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
      } else {
        useAlertStore.getState().push({ variant: 'error', title: messageFor(err, t) });
      }
      setStep(1);
    }
  }

  function close() {
    if (step === 3) return;
    onClose();
  }

  const footer = (
    <>
      {step === 1 && (
        <>
          <CancelButton onClick={onClose}>{t('wizard.common.cancel')}</CancelButton>
          <PrimaryButton
            disabled={!currentToken || !newToken}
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
      {step === 3 && <></>}
    </>
  );

  return (
    <FormDialog open={open} onClose={close} title={t('wizard.resume.title')} footer={footer}>
      <div className="space-y-3">
        {step === 1 && (
          <>
            <p className="text-sm">{t('wizard.resume.body')}</p>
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
          </>
        )}

        {step === 2 && (
          <p className="text-sm">{t('wizard.common.confirm')}?</p>
        )}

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
