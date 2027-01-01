import type { ReactNode } from 'react'
import * as Headless from '@headlessui/react'
import clsx from 'clsx'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog as CatalystDialog, DialogTitle, DialogDescription, DialogBody, DialogActions } from '@/components/catalyst/dialog'
import { useRegisterOpenDialog } from '@/lib/openDialogs'
import { RefusedBanner, UnsavedWork } from './unsaved-work'
import { CancelButton, PrimaryButton, DeleteButton, IconButton } from './buttons'

/**
 * Every open dialog counts as unsaved work, whatever is in it: a form, a wizard, a value that is shown
 * once. It also says itself when saving is no longer possible, for the page behind it is out of reach.
 */
export function Dialog({ children, ...props }: React.ComponentProps<typeof CatalystDialog>) {
  useRegisterOpenDialog(props.open !== false)
  return (
    <CatalystDialog {...props}>
      <UnsavedWork active={props.open !== false} />
      <RefusedBanner />
      {children}
    </CatalystDialog>
  )
}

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
  const { t } = useTranslation('common')
  return (
    <Dialog open={open} onClose={onClose} size={size}>
      <div className="flex items-start justify-between gap-2">
        <DialogTitle className="min-w-0 flex-1">{title}</DialogTitle>
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('actions.close')}
          title={t('actions.close')}
        >
          <X data-slot="icon" size={16} aria-hidden="true" />
        </IconButton>
      </div>
      {description ? <DialogDescription>{description}</DialogDescription> : null}
      <DialogBody>{children}</DialogBody>
      <DialogActions>{footer}</DialogActions>
    </Dialog>
  )
}

interface DrawerProps {
  open: boolean
  onClose: () => void
  ariaLabel: string
  testId?: string
  className?: string
  panelClassName?: string
  children: ReactNode
}

export function Drawer({
  open,
  onClose,
  ariaLabel,
  testId,
  className,
  panelClassName,
  children,
}: DrawerProps) {
  return (
    <Headless.Dialog
      open={open}
      onClose={onClose}
      aria-label={ariaLabel}
      className={clsx('fixed inset-0 z-50 flex', className)}
    >
      <Headless.DialogBackdrop
        aria-hidden="true"
        className="fixed inset-0 bg-black/40"
      />
      <Headless.DialogPanel
        data-testid={testId}
        className={clsx('relative z-10 flex h-full flex-col', panelClassName)}
      >
        {children}
      </Headless.DialogPanel>
    </Headless.Dialog>
  )
}
