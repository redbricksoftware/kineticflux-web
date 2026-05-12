/**
 * Rotate button for a webhook trigger's apiKey input.
 *
 * Renders a small button that opens a ConfirmDialog warning the operator
 * that the old key stops working immediately. On confirm, fires the
 * rotate-by-vertex mutation; the new plaintext signingSecret lands in the
 * canvas-scoped WebhookSecretCache and the apiKey field re-renders with
 * the new value.
 *
 * Gated by save state: a webhook vertex only has a Trigger row after the
 * flow is saved (TriggerSyncService.rebuildForFlow runs inside FlowService.update).
 * If the vertexId isn't in the persisted graph yet, the button is disabled
 * with a tooltip pointing the user at Save.
 */
import { useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useRotateWebhookSecret } from '@/api/triggers';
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

export function RotateApiKeyButton({ orgId, flowId, vertexId }: Props) {
  const rotate = useRotateWebhookSecret(orgId, flowId);
  const [open, setOpen] = useState(false);
  const { data: flow } = useFlow(orgId, flowId);
  const vertexSaved = isVertexInSavedGraph(flow, vertexId);
  const disabled = rotate.isPending || !vertexSaved;
  const title = !vertexSaved ? 'Save the flow before rotating the signing key' : undefined;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={title}
        className="text-xs px-2 py-1 border border-border rounded hover:bg-muted disabled:opacity-50"
      >
        {rotate.isPending ? 'Rotating…' : 'Rotate'}
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Rotate API Key?"
        description="The old key stops working immediately. Any upstream system already configured with the current key will need to be updated."
        confirmLabel="Rotate"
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
