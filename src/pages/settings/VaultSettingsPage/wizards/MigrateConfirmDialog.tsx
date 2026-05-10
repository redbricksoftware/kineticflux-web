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
        {migrate.isPending && (
          <div className="flex items-center gap-2 py-3 text-sm text-zinc-600">
            <span
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900"
              aria-label="Migrating"
              role="status"
            />
            <span>{t('wizard.common.dontClose')}</span>
          </div>
        )}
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
            {t('wizard.migrate.cta')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
