import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMigrateVault } from '@/api/orgVault';
import { useAlertStore } from '@/stores/alertStore';

interface Props {
  open: boolean;
  orgId: string;
  pendingCount: number;
  onClose: () => void;
}

export function MigrateConfirmDialog({ open, orgId, pendingCount, onClose }: Props) {
  const { t } = useTranslation('vault');
  const migrate = useMigrateVault(orgId);

  async function submit() {
    try {
      await migrate.mutateAsync();
      useAlertStore.getState().push({ variant: 'success', title: t('wizard.migrate.toast.success') });
      onClose();
    } catch {
      useAlertStore.getState().push({ variant: 'error', title: t('wizard.common.unexpectedError') });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !migrate.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('wizard.migrate.title', { count: pendingCount })}</DialogTitle>
        </DialogHeader>
        <p className="text-sm">{t('wizard.migrate.body')}</p>
        <div className="flex justify-end gap-2 pt-3">
          <button
            type="button"
            disabled={migrate.isPending}
            onClick={onClose}
            className="rounded border border-zinc-300 px-3 py-1 text-sm"
          >
            {t('wizard.common.cancel')}
          </button>
          <button
            type="button"
            disabled={migrate.isPending}
            onClick={submit}
            className="rounded bg-zinc-900 px-3 py-1 text-sm text-white disabled:bg-zinc-300"
          >
            {migrate.isPending ? '…' : t('wizard.migrate.cta')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
