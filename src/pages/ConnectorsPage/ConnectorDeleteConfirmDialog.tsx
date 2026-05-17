import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceRowDTO, ConnectorInstanceUsageDTO } from '@/api/connectors';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ConnectorDeleteConfirmDialogProps {
  open: boolean;
  instance: ConnectorInstanceRowDTO | null;
  usage: ConnectorInstanceUsageDTO | undefined;
  onOpenChange: (open: boolean) => void;
  onDelete: (connectorInstanceId: string) => void | Promise<void>;
  onDisable: (connectorInstanceId: string) => void | Promise<void>;
  isDeleting: boolean;
  isDisabling: boolean;
}

export function ConnectorDeleteConfirmDialog({
  open,
  instance,
  usage,
  onOpenChange,
  onDelete,
  onDisable,
  isDeleting,
  isDisabling,
}: ConnectorDeleteConfirmDialogProps) {
  const { t } = useTranslation(['settings', 'common']);
  const inUse = (usage?.flowCount ?? 0) > 0;
  const flows = usage?.flows ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {inUse
              ? t('settings:connectors.delete.inUseTitle')
              : t('settings:connectors.delete.title')}
          </DialogTitle>
          <DialogDescription>
            {inUse
              ? t('settings:connectors.delete.inUseDescription', {
                  name: instance?.name ?? '',
                  count: usage?.flowCount ?? 0,
                })
              : t('settings:connectors.delete.confirm', { name: instance?.name ?? '' })}
          </DialogDescription>
        </DialogHeader>

        {inUse && (
          <div className="flex flex-col gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-900/40 dark:bg-amber-950/40">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <AlertTriangle size={14} aria-hidden="true" />
              <span className="font-medium">
                {t('settings:connectors.delete.inUseBanner', { count: usage?.flowCount ?? 0 })}
              </span>
            </div>
            <ul className="ml-6 list-disc text-amber-900 dark:text-amber-200">
              {flows.map((f) => (
                <li key={f.flowId}>
                  <span className="font-medium">{f.flowName}</span>
                  {f.vertexNames.length > 0 && (
                    <span className="text-amber-800/80 dark:text-amber-300/80">
                      {' '}
                      ({f.vertexNames.join(', ')})
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isDeleting || isDisabling}
          >
            {t('common:actions.cancel')}
          </Button>
          {inUse ? (
            <Button
              type="button"
              variant="default"
              onClick={() => {
                if (instance) void onDisable(instance.connectorInstanceId);
              }}
              disabled={isDeleting || isDisabling || !instance}
            >
              {isDisabling
                ? t('common:status.loading')
                : t('settings:connectors.delete.disableInstead')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (instance) void onDelete(instance.connectorInstanceId);
              }}
              disabled={isDeleting || !instance}
            >
              {isDeleting ? t('common:actions.deleting') : t('common:actions.delete')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
