import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui';
import { formatRelativeTime } from '@/lib/format/relativeTime';

// ── Types ────────────────────────────────────────────────────────────────────

export interface ConfirmOverwriteDialogProps {
  open: boolean;
  templateName: string;
  description: string | null;
  updatedAt: string; // ISO date
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

// ── Component ────────────────────────────────────────────────────────────────

export function ConfirmOverwriteDialog({
  open,
  templateName,
  description,
  updatedAt,
  submitting,
  onCancel,
  onConfirm,
}: ConfirmOverwriteDialogProps) {
  const { t } = useTranslation(['flows', 'common']);
  return (
    <ConfirmDialog
      open={open}
      onClose={onCancel}
      onConfirm={onConfirm}
      title={t('flows:saveAsTemplate.overwriteTitle')}
      description={
        <div className="space-y-2 text-sm">
          <p>
            <span className="font-semibold">{templateName}</span>
          </p>
          {description && <p>{description}</p>}
          <p>{t('flows:saveAsTemplate.overwriteLastUpdated', { when: formatRelativeTime(updatedAt, t) })}</p>
          <p>{t('flows:saveAsTemplate.overwriteBody2')}</p>
        </div>
      }
      confirmLabel={submitting ? t('flows:saveAsTemplate.overwriting') : t('flows:saveAsTemplate.overwrite')}
      cancelLabel={t('flows:create.cancel')}
      busy={submitting}
    />
  );
}
