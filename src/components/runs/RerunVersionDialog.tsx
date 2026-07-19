import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { RerunInputModeENUM, RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogActions,
  CancelButton,
  SecondaryButton,
  PrimaryButton,
} from '@/components/ui';

export interface RerunVersionDialogProps {
  open: boolean;
  /** Whether the flow currently has a published version to run against. */
  canRunLatest: boolean;
  /** The inputMode of the action awaiting a version choice; null when no
   *  action is pending. Only relevant to gate "Run the version this run
   *  used" — an ORIGINAL-input rerun already carries real data, so
   *  flowRequiresInputOriginal never applies to it. */
  pendingInputMode?: RerunInputModeENUM | null;
  /** RerunOptionsDTO.flowRequiresInputOriginal (via RerunActions passthrough)
   *  — true when the run's OWN version declares required inputs. Combined
   *  with pendingInputMode===NONE this disables "Run the version this run
   *  used": that combo still 409s FLOW_REQUIRES_INPUT server-side even when
   *  the CURRENT/published version doesn't require input (final-review
   *  over-offer fix — mirrors how canRunLatest disables "Run latest"). */
  flowRequiresInputOriginal?: boolean;
  onCancel: () => void;
  onChoose: (versionMode: RerunVersionModeENUM) => void;
}

/**
 * Shown when the run's flowVersionId differs from the flow's current
 * published version (RerunOptionsDTO.versionDiffers). Lets the user pick
 * which graph the rerun executes — spec 2026-07-18-rerun-ux D3.
 */
export function RerunVersionDialog({
  open,
  canRunLatest,
  pendingInputMode = null,
  flowRequiresInputOriginal = false,
  onCancel,
  onChoose,
}: RerunVersionDialogProps) {
  const { t } = useTranslation(['runs', 'common']);
  // headlessui focuses this ref on open instead of the DOM-first CancelButton
  // (spec: "Run latest published version" is the default-focused action).
  const runLatestRef = useRef<HTMLElement>(null);
  const originalDisabled = pendingInputMode === RerunInputModeENUM.NONE && flowRequiresInputOriginal;

  return (
    <Dialog open={open} onClose={onCancel} size="md" initialFocus={runLatestRef}>
      <DialogTitle>{t('runs:rerun.versionDiffersTitle')}</DialogTitle>
      <DialogDescription>{t('runs:rerun.versionDiffersBody')}</DialogDescription>
      <DialogActions>
        <CancelButton onClick={onCancel}>{t('common:actions.cancel')}</CancelButton>
        <SecondaryButton
          disabled={originalDisabled}
          title={originalDisabled ? t('runs:rerun.originalRequiresInput') : undefined}
          onClick={() => onChoose(RerunVersionModeENUM.ORIGINAL)}
        >
          {t('runs:rerun.runOriginal')}
        </SecondaryButton>
        <PrimaryButton
          ref={runLatestRef}
          disabled={!canRunLatest}
          title={canRunLatest ? undefined : t('runs:rerun.publishFirst')}
          onClick={() => onChoose(RerunVersionModeENUM.CURRENT)}
        >
          {t('runs:rerun.runLatest')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}
