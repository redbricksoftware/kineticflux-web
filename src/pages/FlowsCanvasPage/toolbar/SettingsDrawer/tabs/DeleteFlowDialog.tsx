import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogActions,
  Input,
  Field,
  CancelButton,
  DeleteButton,
} from '@/components/ui';

export interface DeleteFlowDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  flowName: string;
  onConfirm: () => void;
  pending: boolean;
}

interface DeleteFlowDialogFormProps {
  flowName: string;
  onConfirm: () => void;
  onCancel: () => void;
  pending: boolean;
}

// Body is split out and remounted on each open/close via `key={open}` in the
// parent. That gives us a fresh `typed` state on every open without setting
// state inside an effect.
function DeleteFlowDialogForm({
  flowName,
  onConfirm,
  onCancel,
  pending,
}: DeleteFlowDialogFormProps) {
  const { t } = useTranslation('canvas');
  const [typed, setTyped] = useState('');
  const matches = typed.trim() === flowName;

  return (
    <>
      <DialogTitle>
        {t('settings.tab.settings.deleteModal.title', { name: flowName })}
      </DialogTitle>
      <DialogDescription>
        {t('settings.tab.settings.deleteModal.body')}
      </DialogDescription>
      <DialogBody>
        <p className="text-sm text-muted-foreground mb-3">
          {t('settings.tab.settings.deleteModal.policyExplanation')}
        </p>
        <Field>
          <label htmlFor="delete-flow-confirm" className="text-sm font-medium">
            {t('settings.tab.settings.deleteModal.confirmLabel')}
          </label>
          <Input
            id="delete-flow-confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            disabled={pending}
          />
        </Field>
      </DialogBody>
      <DialogActions>
        <CancelButton
          type="button"
          onClick={onCancel}
          disabled={pending}
        >
          {t('settings.tab.settings.deleteModal.cancel')}
        </CancelButton>
        <DeleteButton
          type="button"
          onClick={onConfirm}
          disabled={!matches || pending}
        >
          {t('settings.tab.settings.deleteModal.confirm')}
        </DeleteButton>
      </DialogActions>
    </>
  );
}

export function DeleteFlowDialog({
  open,
  onOpenChange,
  flowName,
  onConfirm,
  pending,
}: DeleteFlowDialogProps) {
  return (
    <Dialog open={open} onClose={() => onOpenChange(false)}>
      <DeleteFlowDialogForm
        key={open ? 'open' : 'closed'}
        flowName={flowName}
        onConfirm={onConfirm}
        onCancel={() => onOpenChange(false)}
        pending={pending}
      />
    </Dialog>
  );
}
