import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMigrateVault } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';
import { MigrationProgressView } from '../components/MigrationProgressView';

type Step = 'confirm' | 'progress' | 'failed';

interface Props {
  open: boolean;
  orgId: string;
  pendingCount: number;
  onClose: () => void;
}

export function MigrateConfirmDialog({ open, orgId, pendingCount, onClose }: Props) {
  const { t } = useTranslation('vault');
  const migrate = useMigrateVault(orgId);
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('confirm');
  const [operationId, setOperationId] = useState<string | null>(null);
  const [failedError, setFailedError] = useState<string | null>(null);

  async function submit() {
    try {
      const result = await migrate.mutateAsync();
      setOperationId(result.operationId);
      setStep('progress');
    } catch {
      useAlertStore.getState().push({ variant: 'error', title: t('wizard.common.unexpectedError') });
    }
  }

  function handleCompleted() {
    void qc.invalidateQueries({ queryKey: ['vault', orgId] });
    void qc.invalidateQueries({ queryKey: ['secretRefs', orgId] });
    useAlertStore.getState().push({ variant: 'success', title: t('wizard.migrate.toast.success') });
    onClose();
  }

  function handleFailed(error: string) {
    setFailedError(error);
    setStep('failed');
  }

  function handleOpenChange(v: boolean) {
    if (!v && step !== 'progress') onClose();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.migrate.title', { count: pendingCount })}</DialogTitle>
        </DialogHeader>

        {step === 'confirm' && (
          <>
            <p className="text-sm">{t('wizard.migrate.body')}</p>
            {migrate.isPending && (
              <div className="flex items-center gap-2 py-3 text-sm text-zinc-600">
                <span
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900"
                  aria-label="Migrating"
                  role="status"
                />
                <span>{t('wizard.common.dontClose')}</span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                disabled={migrate.isPending}
                onClick={onClose}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                {t('wizard.common.cancel')}
              </button>
              <button
                type="button"
                disabled={migrate.isPending}
                onClick={submit}
                className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
              >
                {t('wizard.migrate.cta')}
              </button>
            </div>
          </>
        )}

        {step === 'progress' && operationId && (
          <MigrationProgressView
            orgId={orgId}
            operationId={operationId}
            onCompleted={handleCompleted}
            onFailed={handleFailed}
          />
        )}

        {step === 'failed' && (
          <div className="space-y-3">
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              {failedError ?? t('wizard.common.unexpectedError')}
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
