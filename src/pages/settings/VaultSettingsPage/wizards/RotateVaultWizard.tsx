import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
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
import { getLatestVaultOperation } from '@/api/vaultOperations';
import { isAnswerLost } from '@/lib/httpError';
import {
  getVaultStatus,
  useRotateVaultPreview,
  useRotateVaultCommit,
  type RotatePreviewResponse,
} from '@/api/orgVault';
import { vaultTokenErrorOf } from '@/lib/vaultTokenError';
import { useAlertStore } from '@/stores/alertStore';
import { TokenInputWithStrengthMeter, type TokenValidity } from '../components/TokenInputWithStrengthMeter';
import { OneTimeSecretsDisplay } from '../components/OneTimeSecretsDisplay';
import { useGiveUpRotation } from '../hooks/useGiveUpRotation';
import { RotationProgressView } from '../components/RotationProgressView';

// Step semantics:
//   1 — Pre-rotation introduction (warning + continue).
//   2 — Collect currentToken.
//   3 — Choose newToken source (generated vs. supplied).
//   4 — Final confirmation before kicking off the irreversible-looking work.
//        Clicking Rotate sends /rotate/preview.
//   5 — Spinner while /preview is in flight.
//   6 — Strict one-time display of newToken + freshly re-split shares. User
//        MUST tick the "I saved everything" checkbox before Done becomes
//        clickable. Clicking Done sends /rotate/commit. This is the split
//        that fixes bug #34 (lost token on rewrap failure) and bug #36
//        (post-rotate Recover dead because shares were derived from K_old).
//   7 — Spinner while /commit is in flight (rewrap + finalize + share-meta
//        replacement). A failure here is recoverable — the user already
//        saved the new token from step 6.
//        NOTE: step-8 (share display from SSE `rotation.completed`) is
//        intentionally removed — svc's VaultEventBusService.stripShareData()
//        strips `shares` from every SSE event before it reaches the wire, so
//        `event.shares` is ALWAYS undefined. The user already saved shares
//        from the HTTP preview response at step 6. (web-35-F2)
//   commit-failed — terminal state when /commit threw and we couldn't
//        retry transparently. The user still holds the token from step 6
//        so they can /resume-rotation from the vault status banner.
type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 'commit-failed';

interface Props {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

export function RotateVaultWizard({ open, orgId, onClose }: Props) {
  const { t } = useTranslation('vault');
  const preview = useRotateVaultPreview(orgId);
  const commit = useRotateVaultCommit(orgId);
  const qc = useQueryClient();
  const { giveUp, error: giveUpError, isPending: givingUp } = useGiveUpRotation(orgId);
  const [step, setStep] = useState<Step>(1);
  const [currentToken, setCurrentToken] = useState('');
  const [newSource, setNewSource] = useState<'generated' | 'supplied'>('generated');
  const [newToken, setNewToken] = useState('');
  const [newValidity, setNewValidity] = useState<TokenValidity>({ valid: false, length: 0, score: 0 });
  const [previewResp, setPreviewResp] = useState<RotatePreviewResponse | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [currentError, setCurrentError] = useState(false);
  const [topError, setTopError] = useState<string | null>(null);

  async function runPreview() {
    setCurrentError(false);
    setTopError(null);
    setStep(5);
    try {
      const r = await preview.mutateAsync({
        currentToken,
        newToken: newSource === 'supplied' ? newToken : undefined,
      });
      setPreviewResp(r);
      setStep(6);
    } catch (err: unknown) {
      const e = err as { response?: { status?: number } };
      const status = e?.response?.status;
      if (status === 422) {
        setCurrentError(true);
        setStep(2);
      } else if (status === 409) {
        setTopError(t('wizard.common.errors.rotationInProgress'));
        setStep(4);
      } else {
        // Without an answer nothing is lost: svc gives the same new token again.
        setTopError(status === undefined || status >= 500 ? t('wizard.rotate.errors.previewLost') : vaultTokenErrorOf(err, t));
        setStep(4);
      }
    }
  }

  /** What the page behind shows, and offers next, depends on how the rotation ended. */
  function refreshStatus() {
    void qc.invalidateQueries({ queryKey: ['vault', orgId] });
  }

  function finishRotation() {
    refreshStatus();
    useAlertStore.getState().push({ variant: 'success', title: t('wizard.rotate.toast.success') });
    onClose();
  }

  async function runCommit() {
    if (!previewResp) return;
    setTopError(null);
    setStep(7);
    try {
      const result = await commit.mutateAsync({
        currentToken,
        newToken: previewResp.newToken,
      });
      setOperationId(result.operationId);
      // Step 7 now shows RotationProgressView — SSE events drive the next transition
    } catch (err) {
      // Without an answer it may have begun all the same.
      if (isAnswerLost(err)) {
        const operation = await getLatestVaultOperation(orgId).catch(() => null);
        if (operation?.kind === 'rotation' && operation.status === 'running') {
          setOperationId(operation.operationId);
          return;
        }
        const status = await getVaultStatus(orgId).catch(() => null);
        if (status && status.pendingKekVersion === null && status.kekVersion === previewResp.pendingKekVersion) {
          finishRotation();
          return;
        }
      }
      // The user still has the new token from step 6 — they can
      // /resume-rotation later. Surface a terminal screen but do NOT
      // discard previewResp.
      refreshStatus();
      setStep('commit-failed');
    }
  }

  function close() {
    // Cannot close while a network call is in flight, or while the strict
    // one-time display is showing unsaved secrets (the OneTimeSecretsDisplay
    // gates this internally via beforeunload + useBlocker, but we also
    // gate at the wizard level for clarity).
    if (step === 5 || step === 7) return;
    if (step === 6) return;
    onClose();
  }

  // Steps 6, 7: one-time secrets or SSE-driven — footer managed by child or empty
  const hasOwnFooter = step === 6 || step === 7;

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
          <PrimaryButton disabled={currentToken.length === 0} onClick={() => setStep(3)}>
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
          <SecondaryButton onClick={() => setStep(3)}>{t('wizard.common.back')}</SecondaryButton>
          <PrimaryButton onClick={runPreview}>{t('wizard.rotate.cta.rotate')}</PrimaryButton>
        </>
      )}
      {step === 5 && <></>}
      {'commit-failed' === step && (
        <PrimaryButton onClick={onClose}>{t('wizard.common.done')}</PrimaryButton>
      )}
    </>
  );

  return (
    <FormDialog open={open} onClose={close} title={t('wizard.rotate.title')} footer={footer}>
      <div className="space-y-3">
        {topError && <Banner intent="danger" role="alert">{topError}</Banner>}

        {step === 1 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.rotate.step1.title')}</p>
            <p className="text-sm">{t('wizard.rotate.step1.body')}</p>
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.rotate.step2.title')}</p>
            <Field>
              <Label>{t('wizard.rotate.step2.tokenLabel')}</Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={currentToken}
                onChange={(e) => setCurrentToken(e.target.value)}
                aria-label={t('wizard.rotate.step2.tokenLabel')}
              />
            </Field>
            {currentError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-400">
                {t('wizard.common.errors.canaryMismatch')}
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-sm font-semibold">{t('wizard.rotate.step3.title')}</p>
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
            <p className="text-sm font-semibold">{t('wizard.rotate.step4.title')}</p>
            <p className="text-sm">{t('wizard.rotate.step4.warning')}</p>
          </>
        )}

        {step === 5 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.rotate.step5.body')}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('wizard.common.dontClose')}</div>
          </div>
        )}

        {step === 6 && previewResp && (
          <>
            <OneTimeSecretsDisplay
              token={previewResp.newToken}
              shares={previewResp.newShares}
              threshold={previewResp.threshold}
              totalShares={previewResp.totalShares}
              holderHints={previewResp.holderHints}
              notice={[
                newSource === 'supplied' && previewResp.newToken !== newToken && t('oneTime.notYourToken'),
                previewResp.warning,
              ].filter(Boolean).join(' ')}
              // Commit sends the token, and svc checks it before it encrypts anything.
              retype={{}}
              onDone={runCommit}
              onLeave={() => {
                  void giveUp(currentToken).then((problem) => {
                    if (problem) useAlertStore.getState().push({ variant: 'error', title: t('wizard.rotate.terminal.incomplete'), description: problem });
                  });
                }}
            />
            <div className="space-y-1 border-t border-border pt-3">
              <p className="text-xs text-muted-fg">{t('wizard.giveUp.help')}</p>
              {giveUpError && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{giveUpError}</div>}
              <SecondaryButton
                type="button"
                disabled={givingUp}
                onClick={() => { void giveUp(currentToken).then((problem) => { if (!problem) onClose(); }); }}
              >
                {t('wizard.giveUp.cta')}
              </SecondaryButton>
            </div>
          </>
        )}

        {step === 7 && operationId && (
          <RotationProgressView
            orgId={orgId}
            operationId={operationId}
            onCompleted={() => {
              // SSE strips `shares` from rotation.completed by design
              // (svc VaultEventBusService.stripShareData); the user already
              // saved the new token + shares from the preview HTTP body at
              // step 6. No step-8 share display is needed. (web-35-F2)
              finishRotation();
            }}
            onFailed={(error) => {
              refreshStatus();
              setTopError(error);
              setStep('commit-failed');
            }}
            onLeave={() => { refreshStatus(); onClose(); }}
          />
        )}

        {'commit-failed' === step && (
          <Banner intent="danger" role="alert">
            {t('wizard.rotate.terminal.incomplete')}
          </Banner>
        )}
      </div>
    </FormDialog>
  );
}
