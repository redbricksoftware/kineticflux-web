import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums/permission.enum';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useConnectorInstanceDependents } from '@/api/dependency-graph/useDependents';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface DeleteConnectorInstanceModalInstance {
  connectorInstanceId: string;
  name: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  orgId: string;
  instance: DeleteConnectorInstanceModalInstance;
}

export function DeleteConnectorInstanceModal({ open, onClose, orgId, instance }: Props) {
  const { t } = useTranslation(['settings', 'admin', 'common']);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAdmin = hasPermission(orgId, PermissionENUM.ORG_DEPENDENCY_GRAPH_ADMIN);
  const pushAlert = useAlertStore((s) => s.push);

  const { data: dependents, isLoading } = useConnectorInstanceDependents(orgId, instance.connectorInstanceId);

  const deleteMutation = useDeleteConnectorInstance(orgId);
  const [typedName, setTypedName] = useState('');

  const deps = dependents ?? [];
  const hasDependents = deps.length > 0;

  function handleClose() {
    setTypedName('');
    onClose();
  }

  function handleStandardDelete() {
    deleteMutation.mutate(
      { connectorInstanceId: instance.connectorInstanceId },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:connectors.deleted') });
          handleClose();
        },
      },
    );
  }

  function handleForceDelete() {
    deleteMutation.mutate(
      { connectorInstanceId: instance.connectorInstanceId, force: true },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:connectors.deleted') });
          handleClose();
        },
      },
    );
  }

  function renderBody() {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-6" aria-label={t('common:status.loading')}>
          <span className="animate-spin h-5 w-5 rounded-full border-2 border-border border-t-foreground" aria-hidden="true" />
        </div>
      );
    }

    // Branch 1 — no dependents
    if (!hasDependents) {
      return (
        <>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 size={18} aria-hidden="true" className="text-destructive" />
              {t('settings:connectors.delete.title')}
            </DialogTitle>
            <DialogDescription>
              {t('settings:connectors.delete.confirm', { name: instance.name })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={handleClose} disabled={deleteMutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleStandardDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? t('common:actions.deleting') : t('common:actions.delete')}
            </Button>
          </DialogFooter>
        </>
      );
    }

    // Branch 2 — dependents exist, user is NOT admin
    if (!canAdmin) {
      return (
        <>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle size={18} aria-hidden="true" className="text-amber-500" />
              {t('admin:dependencyGraph.dependents.blockedTitle')}
            </DialogTitle>
            <DialogDescription>
              {t('admin:dependencyGraph.dependents.blocked', { count: deps.length })}
            </DialogDescription>
          </DialogHeader>
          <ul className="ml-1 mt-2 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
            {deps.map((d) => (
              <li key={`${d.flowId}-${d.vertexId}`}>
                <Link
                  to={`/flows/${d.flowId}`}
                  className="text-primary underline-offset-4 hover:underline"
                  onClick={handleClose}
                >
                  {t('admin:dependencyGraph.dependents.perFlow', {
                    componentName: d.componentName,
                    flowId: d.flowId,
                  })}
                </Link>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              {t('common:actions.close')}
            </Button>
          </DialogFooter>
        </>
      );
    }

    // Branch 3 — dependents exist, user IS admin
    return (
      <>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle size={18} aria-hidden="true" className="text-destructive" />
            {t('admin:dependencyGraph.dependents.forceTitle', { name: instance.name })}
          </DialogTitle>
          <DialogDescription>
            {t('admin:dependencyGraph.dependents.forceDescription', { count: deps.length })}
          </DialogDescription>
        </DialogHeader>
        <ul className="ml-1 mt-2 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
          {deps.map((d) => (
            <li key={`${d.flowId}-${d.vertexId}`}>
              <Link
                to={`/flows/${d.flowId}`}
                className="text-primary underline-offset-4 hover:underline"
                onClick={handleClose}
              >
                {t('admin:dependencyGraph.dependents.perFlow', {
                  componentName: d.componentName,
                  flowId: d.flowId,
                })}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor="confirm-name" className="text-sm font-medium text-foreground">
            {t('admin:dependencyGraph.dependents.confirmType')}
          </label>
          <input
            id="confirm-name"
            type="text"
            value={typedName}
            onChange={(e) => { setTypedName(e.target.value); }}
            placeholder={instance.name}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label={t('admin:dependencyGraph.dependents.confirmType')}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={handleClose} disabled={deleteMutation.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleForceDelete}
            disabled={typedName !== instance.name || deleteMutation.isPending}
          >
            {deleteMutation.isPending
              ? t('common:actions.deleting')
              : t('admin:dependencyGraph.dependents.forceDeleteButton', { count: deps.length })}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-md">
        {renderBody()}
      </DialogContent>
    </Dialog>
  );
}
