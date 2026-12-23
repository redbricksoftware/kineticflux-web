import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  PrimaryButton,
  CancelButton,
  Input,
  Field,
  Label,
} from '@/components/ui';
import { useVerifyToken } from '@/api/orgVault';
import { vaultTokenErrorOf } from '@/lib/vaultTokenError';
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
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submit() {
    setError(null);
    try {
      const r = await verify.mutateAsync({ orgToken: token });
      if (r.valid) {
        useAlertStore.getState().push({ variant: 'success', title: t('wizard.verify.toast.success') });
        onClose();
      } else {
        setError(t('wizard.common.errors.canaryMismatch'));
      }
    } catch (err) {
      setError(vaultTokenErrorOf(err, t));
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('wizard.verify.title')}
      footer={
        <>
          <CancelButton onClick={onClose}>{t('wizard.common.cancel')}</CancelButton>
          <PrimaryButton
            disabled={verify.isPending || token.length === 0}
            onClick={() => { void submit(); }}
          >
            {t('wizard.verify.cta')}
          </PrimaryButton>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-3">
        <Field>
          <Label>{t('wizard.verify.tokenLabel')}</Label>
          <Input
            ref={inputRef}
            type="password"
            autoComplete="new-password"
            autoFocus
            value={token}
            onChange={(e) => setToken(e.target.value)}
            aria-label={t('wizard.verify.tokenLabel')}
          />
        </Field>
        {error && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</div>}
      </form>
    </FormDialog>
  );
}
