/**
 * Rotate button for a webhook trigger's apiKey input.
 *
 * Renders a small button that opens a ConfirmDialog warning the operator
 * that the old key stops working immediately. On confirm, fires the
 * rotate-by-vertex mutation; the new plaintext signingSecret lands in the
 * canvas-scoped WebhookSecretCache and the apiKey field re-renders with
 * the new value.
 */
import { useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useRotateWebhookSecret } from '@/api/triggers';

interface Props {
  orgId: string;
  flowId: string;
  vertexId: string;
}

export function RotateApiKeyButton({ orgId, flowId, vertexId }: Props) {
  const rotate = useRotateWebhookSecret(orgId, flowId);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={rotate.isPending}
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
