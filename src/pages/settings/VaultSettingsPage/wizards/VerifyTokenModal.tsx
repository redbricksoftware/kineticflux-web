import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useVerifyToken } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';

interface Props {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

export function VerifyTokenModal({ open, orgId, onClose }: Props) {
  const { t } = useTranslation('vault');
  const verify = useVerifyToken(orgId);
  const [token, setToken] = useState('');
  const [showError, setShowError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submit() {
    setShowError(false);
    try {
      const r = await verify.mutateAsync({ orgToken: token });
      if (r.valid) {
        useAlertStore.getState().push({ variant: 'success', title: t('wizard.verify.toast.success') });
        onClose();
      } else {
        setShowError(true);
      }
    } catch {
      setShowError(true);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.verify.title')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-3">
          <label className="block">
            <span className="text-sm font-medium">{t('wizard.verify.tokenLabel')}</span>
            <input
              ref={inputRef}
              type="password"
              autoComplete="new-password"
              autoFocus
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 font-mono text-sm"
              aria-label={t('wizard.verify.tokenLabel')}
            />
          </label>
          {showError && (
            <div className="text-xs text-red-600">
              {t('wizard.common.errors.canaryMismatch')}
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
              type="submit"
              disabled={verify.isPending || token.length === 0}
              className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
            >
              {t('wizard.verify.cta')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
