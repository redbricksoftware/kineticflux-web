import { useState } from 'react';
import { Upload, AlertTriangle, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
  /**
   * Called when publish fails with a 422 carrying a ValidationError[] array.
   * Receives the unique set of nodeIds that have errors so the canvas can
   * highlight them.
   */
  onPublishFailed?: (nodeIds: string[]) => void;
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
  onPublishFailed,
}: Props) {
  const { t } = useTranslation('canvas');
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
    label = t('publish.pendingLabel');
    className = 'bg-emerald-600 text-white';
  } else if (state === 'unsaved') {
    icon = <AlertTriangle size={12} />;
    label = t('publish.saving');
    title = t('publish.savingTooltip');
    className = 'bg-muted text-muted-foreground';
  } else if (state === 'unpublished') {
    icon = <Upload size={12} />;
    label = t('publish.draftLabel');
    className = 'bg-emerald-600 text-white hover:bg-emerald-700';
  } else {
    icon = <Check size={12} />;
    label = t('publish.publishedLabel');
    title = t('publish.publishedTooltip');
    className = 'bg-muted text-muted-foreground';
  }

  async function handlePublish(): Promise<void> {
    try {
      await publish.mutateAsync();
      push({ variant: 'success', title: t('publish.success') });
      onPublished?.();
    } catch (err) {
      const ax = err as { response?: { data?: { errors?: Array<{ nodeId?: string }> } } };
      const errs = ax?.response?.data?.errors ?? [];
      const nodeIds = Array.from(
        new Set(errs.map((e) => e.nodeId).filter((id): id is string => typeof id === 'string')),
      );
      if (nodeIds.length > 0) {
        push({ variant: 'error', title: t('publish.failedToast', { count: nodeIds.length }) });
        onPublishFailed?.(nodeIds);
      } else {
        push({ variant: 'error', title: t('publish.failed') });
      }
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
          <DialogContent className="max-w-sm [&>button]:hidden" role="dialog" aria-label={t('publish.ariaLabel')}>
            <DialogHeader>
              <DialogTitle>{t('publish.confirmTitle')}</DialogTitle>
              <DialogDescription>
                {t('publish.confirmBody')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                {t('publish.confirmCancel')}
              </Button>
              <Button onClick={() => void handlePublish()} disabled={publish.isPending}>
                {publish.isPending ? t('publish.pendingLabel') : t('publish.confirmSubmit')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
