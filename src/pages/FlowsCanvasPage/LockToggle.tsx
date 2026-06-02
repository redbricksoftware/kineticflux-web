import { useState } from 'react';
import { Lock, LockOpen, LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DangerConfirmDialog } from '@/components/ui';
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
  const { t } = useTranslation('canvas');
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
        push({ variant: 'success', title: t('lock.success') });
      } catch {
        push({ variant: 'error', title: t('lock.failedLock') });
      }
    } else if (isLockedByMe) {
      // Locked by me → unlock
      try {
        await unlock.mutateAsync({});
        push({ variant: 'info', title: t('lock.unlocked') });
      } catch {
        push({ variant: 'error', title: t('lock.failedUnlock') });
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
        push({ variant: 'error', title: t('lock.forceFailed') });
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
    const who = lockedByUserId ?? 'someone';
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
      {/* eslint-disable-next-line no-restricted-syntax -- multi-state toggle pill (unlocked/mine/other); className switches across 3 states with no single intent variant */}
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

      <DangerConfirmDialog
        open={forceConfirmOpen}
        onClose={() => setForceConfirmOpen(false)}
        onConfirm={() => void handleForceUnlock()}
        title={t('lock.forceUnlockTitle')}
        description={t('lock.forceUnlockBody', {
          who: lockedByUserId ?? 'Someone',
          when: lockedAtStr ? t('lock.forceUnlockLockedAt', { when: lockedAtStr }) : '',
        })}
        confirmLabel={t('lock.forceUnlockSubmit')}
        cancelLabel={t('lock.forceUnlockCancel')}
        busy={unlock.isPending}
      />
    </>
  );
}
