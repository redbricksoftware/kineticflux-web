import { useState } from 'react';
import { Upload } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { usePublishFlow } from '@/api/flows/usePublishFlow';
import { useAlertStore } from '@/stores/alertStore';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  orgId: string;
  flowId: string;
  /** True when in-memory canvas !== last server save */
  dirty: boolean;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  /** FLOW_PUBLISH permission */
  canPublish: boolean;
  /** Called after a successful publish so the parent can update state */
  onPublished?: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Compute the display state of the publish button area */
type PublishState = 'unsaved' | 'unpublished' | 'published';

function computePublishState(
  dirty: boolean,
  draftVersionId: string | null,
  publishedVersionId: string | null,
): PublishState {
  if (dirty) return 'unsaved';
  if (draftVersionId !== publishedVersionId) return 'unpublished';
  return 'published';
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PublishButton({
  orgId,
  flowId,
  dirty,
  draftVersionId,
  publishedVersionId,
  canPublish,
  onPublished,
}: Props) {
  const publish = usePublishFlow(orgId, flowId);
  const { push } = useAlertStore();
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (!canPublish) return null;

  const state = computePublishState(dirty, draftVersionId, publishedVersionId);

  const isDisabled =
    publish.isPending ||
    state === 'unsaved' ||
    state === 'published';

  let title: string | undefined;
  if (state === 'unsaved') title = 'Save your changes before publishing.';
  else if (state === 'published') title = 'Everything is published — no pending draft changes.';

  async function handlePublish(): Promise<void> {
    try {
      await publish.mutateAsync();
      push({ variant: 'success', title: 'Flow published' });
      onPublished?.();
    } catch {
      push({ variant: 'error', title: 'Publish failed. Please try again.' });
    } finally {
      setConfirmOpen(false);
    }
  }

  return (
    <>
      {/* Dirty / clean status indicator pill */}
      <span
        data-testid="publish-state-indicator"
        className={[
          'rounded-full px-2 py-0.5 text-xs font-medium',
          state === 'unsaved' && 'bg-amber-100 text-amber-800',
          state === 'unpublished' && 'bg-blue-100 text-blue-800',
          state === 'published' && 'bg-green-100 text-green-800',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {state === 'unsaved' && 'Unsaved changes'}
        {state === 'unpublished' && '• Draft — not published'}
        {state === 'published' && 'Published'}
      </span>

      <button
        type="button"
        data-testid="publish-button"
        disabled={isDisabled}
        title={title}
        onClick={() => setConfirmOpen(true)}
        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <Upload size={12} />
        {publish.isPending ? 'Publishing…' : 'Publish'}
      </button>

      {confirmOpen && (
        <Dialog open onOpenChange={(open) => { if (!open) setConfirmOpen(false); }}>
          <DialogContent className="max-w-sm [&>button]:hidden" role="dialog" aria-label="Confirm publish">
            <DialogHeader>
              <DialogTitle>Publish this draft?</DialogTitle>
              <DialogDescription>
                This will make the current draft the version that triggers and runs use. Any active triggers will immediately use this version.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void handlePublish()} disabled={publish.isPending}>
                {publish.isPending ? 'Publishing…' : 'Publish'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
