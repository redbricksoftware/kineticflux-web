import { useTranslation } from 'react-i18next';
import { DangerConfirmDialog, ConfirmDialog } from '@/components/ui';

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  variant?: 'default' | 'destructive';
  isPending?: boolean;
}

export function ConfirmActionModal({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  variant = 'destructive',
  isPending = false,
}: Props) {
  const { t } = useTranslation('common');
  const DialogComponent = variant === 'destructive' ? DangerConfirmDialog : ConfirmDialog;
  return (
    <DialogComponent
      open={open}
      onClose={onClose}
      onConfirm={onConfirm}
      title={title}
      description={body}
      confirmLabel={confirmLabel}
      cancelLabel={t('actions.cancel')}
      busy={isPending}
    />
  );
}
