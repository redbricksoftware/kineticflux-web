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
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useRotatePollingSecret } from '@/api/triggers';
import { useFlow } from '@/api/flows/useFlow';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import type { FlowVersionDetailDTO } from '@kineticflux/shared-dto/dist/runs/flowVersion.entity';

interface Props {
  orgId: string;
  flowId: string;
  vertexId: string;
}

function isVertexInSavedGraph(flow: unknown, vertexId: string): boolean {
  if (!flow) return false;
  const f = flow as { draftVersion?: FlowVersionDetailDTO | null; publishedVersion?: FlowVersionDetailDTO | null };
  const graph = (f.draftVersion?.data ?? f.publishedVersion?.data) as FlowGraph | undefined;
  if (!graph) return false;
  return (graph.nodes ?? []).some((n) => n.id === vertexId);
}

export function RotatePollingKeyButton({ orgId, flowId, vertexId }: Props) {
  const { t } = useTranslation('canvas');
  const rotate = useRotatePollingSecret(orgId, flowId);
  const [open, setOpen] = useState(false);
  const { data: flow } = useFlow(orgId, flowId);
  const vertexSaved = isVertexInSavedGraph(flow, vertexId);
  const disabled = rotate.isPending || !vertexSaved;
  const title = !vertexSaved ? t('rotate.pollingKey.saveFirstTooltip') : undefined;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={title}
        className="text-xs px-2 py-1 border border-border rounded hover:bg-muted disabled:opacity-50"
      >
        {rotate.isPending ? t('rotate.pending') : t('rotate.pollingKey.label')}
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('rotate.pollingKey.confirmTitle')}
        description={t('rotate.pollingKey.confirmBody')}
        confirmLabel={t('rotate.confirmLabel')}
        confirmVariant="destructive"
        isPending={rotate.isPending}
        onConfirm={async () => {
          setOpen(false);
          await rotate.mutateAsync({ vertexId });
        }}
      />
    </>
  );
}
