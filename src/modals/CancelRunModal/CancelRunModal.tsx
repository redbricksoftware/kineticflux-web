import { useState } from 'react';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { useCancelRun } from '@/api/runs/useCancelRun';
import { DangerConfirmDialog } from '@/components/ui';
import { Banner } from '@/components/ui';

interface Props {
  open: boolean;
  organizationId: string;
  flowRunId: string;
  flowName: string;
  onClose: () => void;
  onCancelled?: () => void;
}

export function CancelRunModal({ open, organizationId, flowRunId, flowName, onClose, onCancelled }: Props) {
  const { t } = useTranslation('runs');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cancel = useCancelRun(organizationId);

  async function handleConfirm() {
    setErrorMsg(null);
    try {
      await cancel.mutateAsync(flowRunId);
      onCancelled?.();
      onClose();
    } catch (err) {
      const ax = err as AxiosError<{ message?: string; code?: string }>;
      const code = ax.response?.data?.code;
      const fallback =
        code === 'RUN_NOT_CANCELLABLE'
          ? t('cancel.errorNotCancellable')
          : ax.response?.data?.message ?? ax.message ?? t('cancel.errorGeneric');
      setErrorMsg(fallback);
    }
  }

  return (
    <DangerConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={() => void handleConfirm()}
      title={t('cancel.title')}
      description={
        <>
          <span>{t('cancel.bodyForFlow', { flowName })}</span>
          {errorMsg && (
            <Banner intent="danger" role="alert" className="mt-3">
              {errorMsg}
            </Banner>
          )}
        </>
      }
      confirmLabel={cancel.isPending ? t('cancel.confirming') : t('cancel.submit')}
      cancelLabel={t('cancel.keepRunning')}
      busy={cancel.isPending}
    />
  );
}
