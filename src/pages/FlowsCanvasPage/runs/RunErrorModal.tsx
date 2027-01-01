import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';
import { useRunError } from '@/api/runs/useRunError';
import { Dialog, DialogTitle, DialogBody, PrimaryButton, CancelButton, IconButton } from '@/components/ui';
import { useRunNodeStatusContext } from './RunEventsContext';
import { JsonTree } from './JsonTree';

interface Props {
  orgId: string;
  flowRunId: string;
  steps?: readonly { id: string; data?: unknown }[];
  manifests?: readonly ComponentManifestDTO[];
  onClose: () => void;
  onJumpToVertex: (vertexId: string) => void;
}

export function RunErrorModal({ orgId, flowRunId, steps, manifests, onClose, onJumpToVertex }: Props) {
  const { t } = useTranslation(['canvas', 'common', ...RUN_FAILURE_NAMESPACES]);
  const { runStatus } = useRunNodeStatusContext();
  const { data, isLoading, isError, refetch } = useRunError({
    orgId,
    flowRunId,
    runStatus,
    enabled: true,
  });
  const err = data?.error;
  const failure = runFailureOf(err, t, steps, manifests);
  // Otherwise the error below says the same.
  const text = failure?.translated ? failure.text : undefined;
  return (
    <Dialog open onClose={onClose} size="3xl">
      <div className="flex items-start justify-between gap-2">
        <DialogTitle>{t('run.errorModal.title')}</DialogTitle>
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('common:actions.close')}
        >
          <X data-slot="icon" size={16} aria-hidden="true" />
        </IconButton>
      </div>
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
              <JsonTree value={err} rootLabel={t('run.errorModal.errorDetails')} />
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
