import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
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
  onCancel: () => void;
  onChoose: (versionMode: RerunVersionModeENUM) => void;
}

/**
 * Shown when the run's flowVersionId differs from the flow's current
 * published version (RerunOptionsDTO.versionDiffers). Lets the user pick
 * which graph the rerun executes — spec 2026-07-18-rerun-ux D3.
 */
export function RerunVersionDialog({ open, canRunLatest, onCancel, onChoose }: RerunVersionDialogProps) {
  const { t } = useTranslation(['runs', 'common']);
  // headlessui focuses this ref on open instead of the DOM-first CancelButton
  // (spec: "Run latest published version" is the default-focused action).
  const runLatestRef = useRef<HTMLElement>(null);

  return (
    <Dialog open={open} onClose={onCancel} size="md" initialFocus={runLatestRef}>
      <DialogTitle>{t('runs:rerun.versionDiffersTitle')}</DialogTitle>
      <DialogDescription>{t('runs:rerun.versionDiffersBody')}</DialogDescription>
      <DialogActions>
        <CancelButton onClick={onCancel}>{t('common:actions.cancel')}</CancelButton>
        <SecondaryButton onClick={() => onChoose(RerunVersionModeENUM.ORIGINAL)}>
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
