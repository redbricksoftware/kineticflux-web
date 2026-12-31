/**
 * Rotate button for a webhook trigger's polling API key.
 *
 * Renders a small button that opens a ConfirmDialog warning the operator
 * that the old polling key stops working immediately. On confirm, fires the
 * rotate-polling mutation; the new plaintext pollingSecret lands in the
 * canvas-scoped WebhookSecretCache and the polling-key reveal block re-renders.
 *
 * Gated by save state: a webhook vertex only has a Trigger row after the
 * flow is saved (TriggerSyncService.rebuildForFlow runs inside FlowService.update).
 * If the vertexId isn't in the persisted graph yet, the button is disabled
 * with a tooltip pointing the user at Save.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog, SecondaryButton } from '@/components/ui';
import { useRotatePollingSecret } from '@/api/triggers';
import { useFlow } from '@/api/flows/useFlow';
import { isVertexInSavedGraph } from './vertexGraphHelpers';

interface Props {
  orgId: string;
  flowId: string;
  vertexId: string;
  /** WEB-SEC-003: a view-only user (no FLOW_EDIT) must not be able to fire
   *  the confirm dialog + rotate mutation — this was the only reveal-block
   *  control not gated on readOnly. Disables with the same tooltip pattern
   *  already used for the unsaved-vertex case. */
  readOnly?: boolean;
}

export function RotatePollingKeyButton({ orgId, flowId, vertexId, readOnly }: Props) {
  const { t } = useTranslation('canvas');
  const rotate = useRotatePollingSecret(orgId, flowId);
  const [open, setOpen] = useState(false);
  const { data: flow } = useFlow(orgId, flowId);
  const vertexSaved = isVertexInSavedGraph(flow, vertexId);
  const disabled = rotate.isPending || !vertexSaved || !!readOnly;
  const title = readOnly ? t('rotate.readOnlyTooltip') : !vertexSaved ? t('rotate.pollingKey.saveFirstTooltip') : undefined;

  return (
    <>
      <SecondaryButton
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={title}
        aria-label={t('rotate.pollingKey.label')}
      >
        {rotate.isPending ? t('rotate.pending') : t('rotate.label')}
      </SecondaryButton>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('rotate.pollingKey.confirmTitle')}
        description={t('rotate.pollingKey.confirmBody')}
        confirmLabel={t('rotate.confirmLabel')}
        cancelLabel={t('rotate.cancelLabel')}
        danger
        busy={rotate.isPending}
        onConfirm={() => {
          // web-20-F3: use mutate() (fire-and-forget) rather than mutateAsync
          // so the hook's own onError handler owns the error toast — no
          // unhandled-rejection noise on key-rotation failures.
          setOpen(false);
          rotate.mutate({ vertexId });
        }}
      />
    </>
  );
}
