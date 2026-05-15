import { useState } from 'react';
import { Upload, AlertTriangle, Check } from 'lucide-react';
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

  const isDisabled = publish.isPending || state === 'unsaved' || state === 'published';

  let icon: React.ReactNode;
  let label: string;
  let title: string | undefined;
  let className: string;

  if (publish.isPending) {
    icon = <Upload size={12} />;
    label = 'Publishing…';
    className = 'bg-emerald-600 text-white';
  } else if (state === 'unsaved') {
    icon = <AlertTriangle size={12} />;
    label = 'Save first';
    title = 'Save your changes before publishing.';
    className = 'bg-muted text-muted-foreground';
  } else if (state === 'unpublished') {
    icon = <Upload size={12} />;
    label = 'Publish draft';
    className = 'bg-emerald-600 text-white hover:bg-emerald-700';
  } else {
    icon = <Check size={12} />;
    label = 'Published';
    title = 'Everything is published — no pending draft changes.';
    className = 'bg-muted text-muted-foreground';
  }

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
      <button
        type="button"
        data-testid="publish-button"
        data-state={state}
        disabled={isDisabled}
        aria-label={label}
        title={title}
        onClick={() => setConfirmOpen(true)}
        className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${className}`}
      >
        {icon}
        {label}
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
