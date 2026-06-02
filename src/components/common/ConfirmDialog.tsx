import { useTranslation } from 'react-i18next';
import {
  CancelButton,
  PrimaryButton,
  DeleteButton,
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogActions,
} from '@/components/ui';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 'destructive' maps to the red DeleteButton; all others use PrimaryButton. */
  confirmVariant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  onConfirm: () => void | Promise<void>;
  isPending?: boolean;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmVariant = 'default',
  onConfirm,
  isPending,
}: ConfirmDialogProps) {
  const { t } = useTranslation('common');
  const cancel = cancelLabel ?? t('actions.cancel');
  const confirm = confirmLabel ?? t('actions.confirm');
  const working = t('status.loading');

  const Confirm = confirmVariant === 'destructive' ? DeleteButton : PrimaryButton;

  return (
    <Dialog open={open} onClose={() => onOpenChange(false)}>
      <DialogTitle>{title}</DialogTitle>
      {description && <DialogDescription>{description}</DialogDescription>}
      <DialogBody />
      <DialogActions>
        <CancelButton
          type="button"
          onClick={() => onOpenChange(false)}
          disabled={isPending}
        >
          {cancel}
        </CancelButton>
        <Confirm
          type="button"
          onClick={() => {
            void onConfirm();
          }}
          disabled={isPending}
        >
          {isPending ? working : confirm}
        </Confirm>
      </DialogActions>
    </Dialog>
  );
}
