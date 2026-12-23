import { useTranslation } from 'react-i18next';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';
import { useRunError } from '@/api/runs/useRunError';
import { Dialog, DialogTitle, DialogBody, PrimaryButton, CancelButton } from '@/components/ui';
import { useRunNodeStatusContext } from './RunEventsContext';
import { JsonTree } from './JsonTree';

interface Props {
  orgId: string;
  flowRunId: string;
  onClose: () => void;
  onJumpToVertex: (vertexId: string) => void;
}

export function RunErrorModal({ orgId, flowRunId, onClose, onJumpToVertex }: Props) {
  const { t } = useTranslation(['canvas', ...RUN_FAILURE_NAMESPACES]);
  const { runStatus } = useRunNodeStatusContext();
  const { data, isLoading, isError, refetch } = useRunError({
    orgId,
    flowRunId,
    runStatus,
    enabled: true,
  });
  const err = data?.error;
  const failure = runFailureOf(err, t);
  // Otherwise the error below says the same.
  const text = failure?.translated ? failure.text : undefined;
  return (
    <Dialog open onClose={onClose} size="3xl">
      <DialogTitle>{t('run.errorModal.title')}</DialogTitle>
      <DialogBody className="max-h-[60vh] overflow-auto">
        {isLoading && <div className="mt-3 text-sm text-muted-fg">{t('run.errorModal.loading')}</div>}
        {isError && (
          <div role="alert" className="mt-3 flex items-center justify-between rounded bg-amber-50 p-2 text-sm text-amber-900">
            <span>{t('run.errorModal.failedToLoad')}</span>
            <CancelButton type="button" onClick={() => void refetch()}>{t('run.retry')}</CancelButton>
          </div>
        )}
        {err && (
          <>
            {text && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{text}</p>}
            <div className="mt-3">
              <JsonTree value={err} rootLabel="FlowRuns.error" />
            </div>
            {err.details?.vertexId && (
              <div className="mt-3 flex justify-end">
                <PrimaryButton
                  type="button"
                  onClick={() => onJumpToVertex(err.details!.vertexId!)}
                >
                  {t('run.errorModal.jumpToVertex')}
                </PrimaryButton>
              </div>
            )}
          </>
        )}
      </DialogBody>
    </Dialog>
  );
}
