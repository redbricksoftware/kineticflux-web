import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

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
      <DialogHeader>
        <DialogTitle>
          {t('settings.tab.settings.deleteModal.title', { name: flowName })}
        </DialogTitle>
        <DialogDescription>
          {t('settings.tab.settings.deleteModal.body')}
        </DialogDescription>
        <p className="text-sm text-muted-foreground">
          {t('settings.tab.settings.deleteModal.policyExplanation')}
        </p>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="delete-flow-confirm">
          {t('settings.tab.settings.deleteModal.confirmLabel')}
        </Label>
        <Input
          id="delete-flow-confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={pending}
        />
      </div>

      <DialogFooter className="gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
        >
          {t('settings.tab.settings.deleteModal.cancel')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={onConfirm}
          disabled={!matches || pending}
        >
          {t('settings.tab.settings.deleteModal.confirm')}
        </Button>
      </DialogFooter>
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DeleteFlowDialogForm
          key={open ? 'open' : 'closed'}
          flowName={flowName}
          onConfirm={onConfirm}
          onCancel={() => onOpenChange(false)}
          pending={pending}
        />
      </DialogContent>
    </Dialog>
  );
}
