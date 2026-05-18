import { useEffect, useState } from 'react';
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

export function DeleteFlowDialog({
  open,
  onOpenChange,
  flowName,
  onConfirm,
  pending,
}: DeleteFlowDialogProps) {
  const { t } = useTranslation('canvas');
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const matches = typed.trim() === flowName;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t('settings.tab.settings.deleteModal.title', { name: flowName })}
          </DialogTitle>
          <DialogDescription>
            {t('settings.tab.settings.deleteModal.body')}
          </DialogDescription>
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
            onClick={() => onOpenChange(false)}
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
      </DialogContent>
    </Dialog>
  );
}
