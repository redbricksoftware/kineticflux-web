import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  useRotateVaultPreview,
  useRotateVaultCommit,
  type RotatePreviewResponse,
} from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { TokenInputWithStrengthMeter, type TokenValidity } from '../components/TokenInputWithStrengthMeter';
import { OneTimeSecretsDisplay } from '../components/OneTimeSecretsDisplay';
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
//   commit-failed — terminal state when /commit threw and we couldn't
//        retry transparently. The user still holds the token from step 6
//        so they can /resume-rotation from the vault status banner.
type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 'commit-failed';

interface Props {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

export function RotateVaultWizard({ open, orgId, onClose }: Props) {
  const { t } = useTranslation('vault');
  const preview = useRotateVaultPreview(orgId);
  const commit = useRotateVaultCommit(orgId);
  const [step, setStep] = useState<Step>(1);
  const [currentToken, setCurrentToken] = useState('');
  const [newSource, setNewSource] = useState<'generated' | 'supplied'>('generated');
  const [newToken, setNewToken] = useState('');
  const [newValidity, setNewValidity] = useState<TokenValidity>({ valid: false, length: 0, score: 0 });
  const [previewResp, setPreviewResp] = useState<RotatePreviewResponse | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [commitShares, setCommitShares] = useState<{ shares?: string[]; threshold?: number; totalShares?: number } | null>(null);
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
        setTopError(t('wizard.common.unexpectedError'));
        setStep(4);
      }
    }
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
    } catch {
      // The user still has the new token from step 6 — they can
      // /resume-rotation later. Surface a terminal screen but do NOT
      // discard previewResp.
      setStep('commit-failed');
    }
  }

  function close() {
    // Cannot close while a network call is in flight, or while the strict
    // one-time display is showing unsaved secrets (the OneTimeSecretsDisplay
    // gates this internally via beforeunload + useBlocker, but we also
    // gate at the wizard level for clarity).
    if (step === 5 || step === 7 || step === 8) return;
    if (step === 6) return;
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.rotate.title')}</DialogTitle>
        </DialogHeader>

        {topError && (
          <div className="mb-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">
            {topError}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.rotate.step1.title')}</h3>
            <p className="text-sm">{t('wizard.rotate.step1.body')}</p>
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
                onClick={() => setStep(2)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.common.continue')}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.rotate.step2.title')}</h3>
            <label className="block">
              <span className="text-sm font-medium">
                {t('wizard.rotate.step2.tokenLabel')}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={currentToken}
                onChange={(e) => setCurrentToken(e.target.value)}
                aria-label={t('wizard.rotate.step2.tokenLabel')}
                className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
            </label>
            {currentError && (
              <div className="text-xs text-red-600">
                {t('wizard.common.errors.canaryMismatch')}
              </div>
            )}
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
                disabled={currentToken.length === 0}
                onClick={() => setStep(3)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {t('wizard.common.continue')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.rotate.step3.title')}</h3>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={newSource === 'generated'}
                onChange={() => setNewSource('generated')}
              />
              {t('wizard.rotate.step3.useGenerated')}
            </label>
            <label className="flex items-center gap-2 text-sm">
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
                disabled={newSource === 'supplied' && !newValidity.valid}
                onClick={() => setStep(4)}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {t('wizard.common.continue')}
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.rotate.step4.title')}</h3>
            <p className="text-sm">{t('wizard.rotate.step4.warning')}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('wizard.common.back')}
              </button>
              <button
                type="button"
                onClick={runPreview}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.rotate.cta.rotate')}
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3 py-6 text-center">
            <div className="text-sm">{t('wizard.rotate.step5.body')}</div>
            <div className="text-xs text-zinc-500">{t('wizard.common.dontClose')}</div>
          </div>
        )}

        {step === 6 && previewResp && (
          <OneTimeSecretsDisplay
            token={previewResp.newToken}
            shares={previewResp.newShares}
            threshold={previewResp.threshold}
            totalShares={previewResp.totalShares}
            holderHints={previewResp.holderHints}
            notice={previewResp.warning}
            onDone={runCommit}
          />
        )}

        {step === 7 && operationId && (
          <RotationProgressView
            orgId={orgId}
            operationId={operationId}
            onCompleted={(data) => {
              setCommitShares(data);
              if (data.shares && data.shares.length > 0) {
                setStep(8);
              } else {
                useAlertStore.getState().push({ variant: 'success', title: t('wizard.rotate.toast.success') });
                onClose();
              }
            }}
            onFailed={(error) => {
              setTopError(error);
              setStep('commit-failed');
            }}
          />
        )}

        {step === 8 && commitShares?.shares && (
          <OneTimeSecretsDisplay
            shares={commitShares.shares}
            threshold={commitShares.threshold ?? 0}
            totalShares={commitShares.totalShares ?? 0}
            holderHints={previewResp?.holderHints ?? []}
            onDone={() => {
              useAlertStore.getState().push({ variant: 'success', title: t('wizard.rotate.toast.success') });
              onClose();
            }}
          />
        )}

        {step === 'commit-failed' && (
          <div className="space-y-3">
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              {t('wizard.rotate.terminal.incomplete')}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.common.done')}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
