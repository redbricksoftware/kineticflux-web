/**
 * W9.4 / WEB-BUG-004 — shown when a save is rejected with 409 FLOW_VERSION_STALE
 * because another editor saved the same flow first (`variant="save"`), and
 * WEB-BUG-0XX — shown when their version arrives on a plain refetch while this
 * user is still editing, before any save is attempted (`variant="incoming"`).
 *
 * One dialog for both because it is one situation from the user's side: someone
 * else's work and yours both exist, and only they can say which wins. The
 * variants differ in nothing but the sentence that explains how we found out.
 *
 * Design invariant: this dialog NEVER touches the canvas graph on its own. The
 * user's unsaved work stays exactly where it was until they explicitly pick one
 * of the actions below. A bare "your changes were lost" toast would be worse
 * than the silent overwrite it replaces — the user would lose the work AND be
 * blamed for it — so the default action (and the Esc / backdrop target) is
 * "Keep editing", which does nothing at all.
 *
 * "Overwrite" is safe to offer because flow_versions is append-only: the other
 * editor's version survives as a row and stays reachable from Version History.
 * Nothing is destroyed by proceeding — it just stops being the draft.
 */
import { useTranslation } from 'react-i18next';
import { dateTimeOrNull } from '@/lib/format/dateTime';
import { FormDialog, CancelButton, PrimaryButton, DeleteButton } from '@/components/ui';

/** The 409 body svc returns for a stale version token. */
export interface FlowVersionConflict {
  code: 'FLOW_VERSION_STALE';
  /** Identifies the version to show the user AND is the token to re-send to overwrite. */
  currentVersionId: string;
  currentVersionNumber?: number | null;
  updatedByUserId?: string | null;
  updatedByName?: string | null;
  updatedAt?: string | null;
}

export interface SaveConflictDialogProps {
  conflict: FlowVersionConflict | null;
  /**
   * 'save' — your save was rejected (409). 'incoming' — their version turned up
   * on a refetch and we declined to apply it over your unsaved edits.
   */
  variant?: 'save' | 'incoming';
  /** The other version is what the assistant did for this user, not somebody else's. */
  byAssistant?: boolean;
  /** Dismiss. Canvas untouched, still dirty. The default action. */
  onKeepEditing: () => void;
  /** Re-send the same graph against `conflict.currentVersionId`. */
  onOverwrite: () => void;
  /** Reload the server version, discarding the local graph. Destructive. */
  onDiscardMine: () => void;
  /**
   * Open the version-history panel focused on the conflicting version.
   *
   * NOT wired in the W9.4 wave: the panel lives in the settings drawer whose
   * open state is private to SettingsDrawerTrigger, so surfacing it from here
   * means lifting state through three toolbar components — more churn than a
   * convenience link justifies in a ticket about save concurrency. The dialog
   * already names who saved and when, and History is one click away in the
   * drawer. The prop exists so wiring it later is additive.
   */
  onViewTheirs?: () => void;
  /**
   * Take the advisory edit lock so this cannot recur — the conflict is
   * detection; the lock is prevention. Same wiring constraint as onViewTheirs
   * (the mutation lives in the toolbar's LockToggle), so also unwired for now.
   */
  onTakeLock?: () => void;
  busy?: boolean;
}

export function SaveConflictDialog({ conflict, variant = 'save', byAssistant = false, onKeepEditing, onOverwrite, onDiscardMine, onViewTheirs, onTakeLock, busy }: SaveConflictDialogProps) {
  const { t } = useTranslation('canvas');

  const who = byAssistant ? t('saveConflict.assistant') : conflict?.updatedByName ?? t('saveConflict.unknownUser');
  const when = dateTimeOrNull(conflict?.updatedAt);
  const incoming = variant === 'incoming';

  return (
    <FormDialog
      open={conflict !== null}
      // Esc and backdrop click both land here — routed to the non-destructive
      // action on purpose. Dismissing must never cost the user their graph.
      onClose={onKeepEditing}
      title={byAssistant ? t('saveConflict.assistant.title') : incoming ? t('saveConflict.incoming.title') : t('saveConflict.title')}
      description={
        incoming
          ? when
            ? t('saveConflict.incoming.descriptionWithTime', { who, when })
            : t('saveConflict.incoming.description', { who })
          : when
            ? t('saveConflict.descriptionWithTime', { who, when })
            : t('saveConflict.description', { who })
      }
      footer={
        <>
          {/* Destructive, and named as such — never the default. */}
          <DeleteButton onClick={onDiscardMine} disabled={busy}>
            {byAssistant ? t('saveConflict.assistant.discardMine') : t('saveConflict.discardMine')}
          </DeleteButton>
          <CancelButton onClick={onOverwrite} disabled={busy}>
            {byAssistant ? t('saveConflict.assistant.overwrite') : incoming ? t('saveConflict.incoming.overwrite') : t('saveConflict.overwrite')}
          </CancelButton>
          {/* Default. Does nothing, which is the point. */}
          <PrimaryButton onClick={onKeepEditing} disabled={busy} autoFocus>
            {t('saveConflict.keepEditing')}
          </PrimaryButton>
        </>
      }
    >
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t('saveConflict.reassurance')}</p>
      {onViewTheirs || onTakeLock ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {onViewTheirs ? (
            <CancelButton onClick={onViewTheirs} disabled={busy}>
              {t('saveConflict.viewTheirs')}
            </CancelButton>
          ) : null}
          {onTakeLock ? (
            <CancelButton onClick={onTakeLock} disabled={busy}>
              {t('saveConflict.takeLock')}
            </CancelButton>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  );
}
