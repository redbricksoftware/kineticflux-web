import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRecoverVault, type RecoverVaultResponse } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { TokenInputWithStrengthMeter, type TokenValidity } from '../components/TokenInputWithStrengthMeter';
import { ShareCollectorList } from '../components/ShareCollectorList';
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
  const [step, setStep] = useState<Step>(1);
  const [shares, setShares] = useState<string[]>(Array.from({ length: minShares }, () => ''));
  const [newSource, setNewSource] = useState<'generated' | 'supplied'>('generated');
  const [newToken, setNewToken] = useState('');
  const [newValidity, setNewValidity] = useState<TokenValidity>({ valid: false, length: 0, score: 0 });
  const [response, setResponse] = useState<RecoverVaultResponse | null>(null);
  const [sharesError, setSharesError] = useState(false);

  async function submit() {
    setSharesError(false);
    setStep(5);
    try {
      const filled = shares.filter((s) => s.length > 0);
      const r = await recover.mutateAsync({
        shares: filled,
        newToken: newSource === 'supplied' ? newToken : undefined,
      });
      setResponse(r);
      setStep(6);
    } catch {
      setSharesError(true);
      setStep(2);
    }
  }

  function close() {
    if (step === 5 || step === 6) return;
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.recover.title')}</DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.recover.step1.title')}</h3>
            <p className="text-sm">{t('wizard.recover.step1.body')}</p>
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
            <h3 className="text-sm font-semibold">{t('wizard.recover.step2.title')}</h3>
            <ShareCollectorList
              minShares={minShares}
              maxShares={maxShares}
              value={shares}
              onChange={setShares}
            />
            {sharesError && (
              <div className="text-xs text-red-600">{t('wizard.common.errors.canaryMismatch')}</div>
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
                disabled={shares.filter(Boolean).length < minShares}
                onClick={() => { setSharesError(false); setStep(3); }}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {t('wizard.common.continue')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('wizard.recover.step3.title')}</h3>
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
            <h3 className="text-sm font-semibold">{t('wizard.recover.step4.title')}</h3>
            <p className="text-sm">{t('wizard.recover.step4.warning')}</p>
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
                onClick={submit}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white"
              >
                {t('wizard.recover.cta')}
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

        {step === 6 && response && (() => {
          // Recover atomically regenerates fresh shares from the new K_derived
          // (server-side, same threshold/totalShares as before). When present,
          // surface them via OneTimeSecretsDisplay alongside the new token so
          // the user never has to deal with a "no recovery shares" state.
          // Falls back to the old "no shares" notice when the org somehow
          // had no shares configured pre-recover (degenerate case). See meta
          // task #36.
          const newShares = response.newShares ?? [];
          const hasShares = newShares.length > 0;
          return (
            <OneTimeSecretsDisplay
              token={response.generatedToken}
              shares={newShares}
              threshold={hasShares ? minShares : 0}
              totalShares={hasShares ? newShares.length : 0}
              holderHints={hasShares ? new Array(newShares.length).fill('') : []}
              notice={hasShares ? undefined : t('wizard.recover.warning.noShares')}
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
      </DialogContent>
    </Dialog>
  );
}
