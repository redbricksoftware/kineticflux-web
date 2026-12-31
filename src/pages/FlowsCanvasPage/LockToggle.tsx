import { useState } from 'react';
import { Lock, LockOpen, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { DangerConfirmDialog } from '@/components/ui';
import { useLockFlow, useUnlockFlow } from '@/api/flows/useFlowLock';
import { useAlertStore } from '@/stores/alertStore';
import { PillQuietButton } from './toolbar/pill/pillAtoms';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  orgId: string;
  flowId: string;
  isLocked: boolean;
  lockedByUserId: string | null;
  /** Null or absent: svc does not know the person any more. */
  lockedByName?: string | null;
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
  lockedByName,
  lockedAt,
  currentUserId,
  canForceUnlock,
  canEdit,
}: Props) {
  const { t } = useTranslation('canvas');
  const lock = useLockFlow(orgId, flowId);
  const unlock = useUnlockFlow(orgId, flowId);
  const push = useAlertStore((s) => s.push);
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
        push({ variant: 'success', title: t('lock.success') });
      } catch (err: unknown) {
        push({ variant: 'error', title: t('lock.failedLock'), description: refusalReasonOf(err, t) });
      }
    } else if (isLockedByMe) {
      // Locked by me → unlock
      try {
        await unlock.mutateAsync({});
        push({ variant: 'info', title: t('lock.unlocked') });
      } catch (err: unknown) {
        push({ variant: 'error', title: t('lock.failedUnlock'), description: refusalReasonOf(err, t) });
      }
    } else if (isLockedByOther && canForceUnlock) {
      // Locked by other → offer force-unlock if admin
      setForceConfirmOpen(true);
    }
  }

  async function handleForceUnlock(): Promise<void> {
    try {
      await unlock.mutateAsync({ force: true });
      push({ variant: 'info', title: t('lock.forceSuccess') });
    } catch (err: unknown) {
      const axErr = err as { response?: { data?: { code?: string } } };
      if (axErr?.response?.data?.code === 'FORCE_UNLOCK_REQUIRES_ADMIN') {
        push({ variant: 'error', title: t('lock.forceFailedAdmin') });
      } else {
        push({ variant: 'error', title: t('lock.forceFailed'), description: refusalReasonOf(err, t) });
      }
    } finally {
      setForceConfirmOpen(false);
    }
  }

  // Compute tooltip
  let title: string;
  if (!isLocked) {
    title = canEdit ? t('lock.lock') : t('lock.noEditPermission');
  } else if (isLockedByMe) {
    title = t('lock.lockedByMe');
  } else {
    const who = lockedByName ?? t('canvas.lockedSaveError.unknownUser');
    if (lockedAtStr) {
      title = canForceUnlock
        ? t('lock.lockedByOtherForceUnlock', { who, when: lockedAtStr })
        : t('lock.lockedByOther', { who, when: lockedAtStr });
    } else {
      title = canForceUnlock
        ? t('lock.lockedByOtherForceUnlockNoWhen', { who })
        : t('lock.lockedByOtherNoWhen', { who });
    }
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
      <PillQuietButton
        iconOnly
        data-testid="lock-toggle"
        disabled={isPending || !clickable}
        title={title}
        aria-label={title}
        onClick={() => void handleClick()}
        className={isLockedByOther ? 'text-red-600 dark:text-red-400' : ''}
      >
        <Icon className="h-4 w-4" />
      </PillQuietButton>

      <DangerConfirmDialog
        open={forceConfirmOpen}
        onClose={() => setForceConfirmOpen(false)}
        onConfirm={() => void handleForceUnlock()}
        title={t('lock.forceUnlockTitle')}
        description={t('lock.forceUnlockBody', {
          who: lockedByName ?? t('saveConflict.unknownUser'),
          when: lockedAtStr ? t('lock.forceUnlockLockedAt', { when: lockedAtStr }) : '',
        })}
        confirmLabel={t('lock.forceUnlockSubmit')}
        cancelLabel={t('lock.forceUnlockCancel')}
        busy={unlock.isPending}
      />
    </>
  );
}
