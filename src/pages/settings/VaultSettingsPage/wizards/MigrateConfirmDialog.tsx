import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  FormDialog,
  PrimaryButton,
  CancelButton,
  Banner,
} from '@/components/ui';
import { useMigrateVault } from '@/api/orgVault';
import { getLatestVaultOperation } from '@/api/vaultOperations';
import { isAnswerLost } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { MigrationProgressView } from '../components/MigrationProgressView';

type Step = 'confirm' | 'progress' | 'partly' | 'failed';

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
  const [failedCount, setFailedCount] = useState(0);
  const [failedError, setFailedError] = useState<string | null>(null);

  async function submit() {
    try {
      const result = await migrate.mutateAsync();
      setOperationId(result.operationId);
      setStep('progress');
    } catch (err) {
      // Without an answer it may have begun all the same.
      const operation = isAnswerLost(err) ? await getLatestVaultOperation(orgId).catch(() => null) : null;
      if (operation?.kind === 'migration' && operation.status === 'running') {
        setOperationId(operation.operationId);
        setStep('progress');
      }
      // The global MutationCache.onError sink says why.
    }
  }

  function refresh() {
    void qc.invalidateQueries({ queryKey: ['vault', orgId] });
    void qc.invalidateQueries({ queryKey: ['secretRefs', orgId] });
  }

  function handleCompleted(failed: number) {
    refresh();
    if (failed > 0) {
      setFailedCount(failed);
      setStep('partly');
      return;
    }
    useAlertStore.getState().push({ variant: 'success', title: t('wizard.migrate.toast.success') });
    onClose();
  }

  function handleFailed(error: string) {
    refresh();
    setFailedError(error);
    setStep('failed');
  }

  function handleOpenChange(v: boolean) {
    if (!v && step !== 'progress') onClose();
  }

  const footer = (
    <>
      {step === 'confirm' && (
        <>
          <CancelButton disabled={migrate.isPending} onClick={onClose}>
            {t('wizard.common.cancel')}
          </CancelButton>
          <PrimaryButton disabled={migrate.isPending} onClick={submit}>
            {t('wizard.migrate.cta')}
          </PrimaryButton>
        </>
      )}
      {step === 'progress' && <></>}
      {step === 'partly' && (
        <>
          <CancelButton disabled={migrate.isPending} onClick={onClose}>{t('wizard.common.close')}</CancelButton>
          <PrimaryButton disabled={migrate.isPending} onClick={submit}>{t('wizard.common.tryAgain')}</PrimaryButton>
        </>
      )}
      {step === 'failed' && (
        <PrimaryButton onClick={onClose}>{t('wizard.common.done')}</PrimaryButton>
      )}
    </>
  );

  return (
    <FormDialog
      open={open}
      onClose={() => handleOpenChange(false)}
      title={t('wizard.migrate.title', { count: pendingCount })}
      footer={footer}
    >
      <div className="space-y-3">
        {step === 'confirm' && (
          <>
            <p className="text-sm">{t('wizard.migrate.body')}</p>
            {migrate.isPending && (
              <div className="flex items-center gap-2 py-3 text-sm text-zinc-600 dark:text-zinc-400">
                <span
                  className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900"
                  aria-label={t('wizard.migrate.progress.aria')}
                  role="status"
                />
                <span>{t('wizard.common.dontClose')}</span>
              </div>
            )}
          </>
        )}

        {step === 'progress' && operationId && (
          <MigrationProgressView
            orgId={orgId}
            operationId={operationId}
            onCompleted={handleCompleted}
            onFailed={handleFailed}
            onLeave={() => { refresh(); onClose(); }}
          />
        )}

        {step === 'partly' && (
          <Banner intent="warning" role="alert">{t('wizard.migrate.partly', { count: failedCount })}</Banner>
        )}

        {step === 'failed' && (
          <Banner intent="danger" role="alert">
            {failedError ?? t('wizard.common.unexpectedError')}
          </Banner>
        )}
      </div>
    </FormDialog>
  );
}
