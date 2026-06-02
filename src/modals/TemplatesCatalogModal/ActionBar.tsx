import { useTranslation } from 'react-i18next';
import { CancelButton, PrimaryButton } from '@/components/ui';

export interface ActionBarProps {
  selectedKey: string | null;
  submitting?: boolean;
  onCancel: () => void;
  onContinue: () => void;
}

export function ActionBar({
  selectedKey,
  submitting = false,
  onCancel,
  onContinue,
}: ActionBarProps) {
  const { t } = useTranslation('common');
  const disabled = selectedKey === null || submitting;

  return (
    <div className="flex items-center justify-end gap-2 border-t border-border bg-background px-4 py-3">
      <CancelButton type="button" onClick={onCancel} disabled={submitting}>
        {t('actions.cancel')}
      </CancelButton>
      <PrimaryButton
        type="button"
        onClick={onContinue}
        disabled={disabled}
        aria-disabled={disabled}
      >
        {t('actions.continue')}
      </PrimaryButton>
    </div>
  );
}
