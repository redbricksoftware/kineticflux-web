import { useState } from 'react';
import { Lock, LockOpen, LockKeyhole } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useLockFlow, useUnlockFlow } from '@/api/flows/useFlowLock';
import { useAlertStore } from '@/stores/alertStore';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  orgId: string;
  flowId: string;
  isLocked: boolean;
  lockedByUserId: string | null;
  lockedAt: Date | null;
  /** Current user's userId */
  currentUserId: string;
  /** Whether the current user has MEMBERSHIP_MANAGE (enables force-unlock) */
  canForceUnlock: boolean;
  /** Whether the current user has FLOW_EDIT */
  canEdit: boolean;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function LockToggle({
  orgId,
  flowId,
  isLocked,
  lockedByUserId,
  lockedAt,
  currentUserId,
  canForceUnlock,
  canEdit,
}: Props) {
  const lock = useLockFlow(orgId, flowId);
  const unlock = useUnlockFlow(orgId, flowId);
  const { push } = useAlertStore();
  const [forceConfirmOpen, setForceConfirmOpen] = useState(false);

  const isLockedByMe = isLocked && lockedByUserId === currentUserId;
  const isLockedByOther = isLocked && lockedByUserId !== currentUserId;
  const isPending = lock.isPending || unlock.isPending;

  const lockedAtStr = lockedAt
    ? new Date(lockedAt).toLocaleString()
    : '';

  async function handleClick(): Promise<void> {
    if (!isLocked) {
      // Unlocked → lock
      if (!canEdit) return;
      try {
        await lock.mutateAsync();
        push({ variant: 'success', title: 'Flow locked for editing.' });
      } catch {
        push({ variant: 'error', title: 'Failed to lock the flow.' });
      }
    } else if (isLockedByMe) {
      // Locked by me → unlock
      try {
        await unlock.mutateAsync({});
        push({ variant: 'info', title: 'Flow unlocked.' });
      } catch {
        push({ variant: 'error', title: 'Failed to unlock the flow.' });
      }
    } else if (isLockedByOther && canForceUnlock) {
      // Locked by other → offer force-unlock if admin
      setForceConfirmOpen(true);
    }
  }

  async function handleForceUnlock(): Promise<void> {
    try {
      await unlock.mutateAsync({ force: true });
      push({ variant: 'info', title: 'Flow force-unlocked.' });
    } catch (err: unknown) {
      const axErr = err as { response?: { data?: { code?: string } } };
      if (axErr?.response?.data?.code === 'FORCE_UNLOCK_REQUIRES_ADMIN') {
        push({ variant: 'error', title: 'Force unlock requires admin or owner role.' });
      } else {
        push({ variant: 'error', title: 'Failed to force-unlock the flow.' });
      }
    } finally {
      setForceConfirmOpen(false);
    }
  }

  // Compute tooltip
  let title: string;
  if (!isLocked) {
    title = canEdit ? 'Lock this flow for editing.' : 'Lock (no edit permission)';
  } else if (isLockedByMe) {
    title = 'You have this flow locked. Click to unlock.';
  } else {
    const who = lockedByUserId ?? 'someone';
    const when = lockedAtStr ? ` at ${lockedAtStr}` : '';
    title = canForceUnlock
      ? `Locked by ${who}${when}. Click to force-unlock (admin).`
      : `Locked by ${who}${when}. Ask them to unlock.`;
  }

  // Icon selection
  let Icon = LockOpen;
  if (isLockedByMe) Icon = LockKeyhole;
  else if (isLockedByOther) Icon = Lock;

  const clickable = !isLocked
    ? canEdit
    : isLockedByMe || canForceUnlock;

  return (
    <>
      <button
        type="button"
        data-testid="lock-toggle"
        disabled={isPending || !clickable}
        title={title}
        onClick={() => void handleClick()}
        className={[
          'rounded-md border px-2 py-1.5 text-sm hover:bg-accent disabled:opacity-50',
          isLockedByOther ? 'border-red-300 bg-red-50 text-red-700' : 'border-border bg-background text-foreground',
        ].join(' ')}
      >
        <Icon className="h-4 w-4" />
      </button>

      {forceConfirmOpen && (
        <Dialog open onOpenChange={(open) => { if (!open) setForceConfirmOpen(false); }}>
          <DialogContent className="max-w-sm [&>button]:hidden" role="dialog" aria-label="Force unlock flow">
            <DialogHeader>
              <DialogTitle>Force unlock this flow?</DialogTitle>
              <DialogDescription>
                {lockedByUserId ?? 'Someone'} is currently editing this flow
                {lockedAtStr ? ` (locked at ${lockedAtStr})` : ''}. Force-unlocking
                may cause them to lose unsaved changes if they save after this.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setForceConfirmOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleForceUnlock()}
                disabled={unlock.isPending}
              >
                Force unlock
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
