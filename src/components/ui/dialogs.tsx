import type { ReactNode } from 'react'
import { Dialog, DialogTitle, DialogDescription, DialogBody, DialogActions } from '@/components/catalyst/dialog'
import { RefusedBanner, UnsavedWork } from './unsaved-work'
import { CancelButton, PrimaryButton, DeleteButton } from './buttons'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: ReactNode
  description?: ReactNode
  confirmLabel: ReactNode
  cancelLabel: ReactNode
  danger?: boolean
  busy?: boolean
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger,
  busy,
}: ConfirmDialogProps) {
  const Confirm = danger ? DeleteButton : PrimaryButton
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>{title}</DialogTitle>
      {description ? <DialogDescription>{description}</DialogDescription> : null}
      <DialogActions>
        <CancelButton onClick={onClose}>{cancelLabel}</CancelButton>
        <Confirm onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Confirm>
      </DialogActions>
    </Dialog>
  )
}

export const DangerConfirmDialog = (props: Omit<ConfirmDialogProps, 'danger'>) => (
  <ConfirmDialog danger {...props} />
)

interface FormDialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer: ReactNode
  size?: React.ComponentProps<typeof Dialog>['size']
}

export function FormDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'lg',
}: FormDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} size={size}>
      <DialogTitle>{title}</DialogTitle>
      {description ? <DialogDescription>{description}</DialogDescription> : null}
      <UnsavedWork />
      <RefusedBanner />
      <DialogBody>{children}</DialogBody>
      <DialogActions>{footer}</DialogActions>
    </Dialog>
  )
}
