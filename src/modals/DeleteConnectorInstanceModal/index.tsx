import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useConnectorInstanceDependents } from '@/api/dependency-graph/useDependents';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import { messageFor } from '@/lib/httpError';
import {
  FormDialog,
  CancelButton,
  DeleteButton,
  Input,
} from '@/components/ui';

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
  const { t } = useTranslation(['settings', 'admin', 'common', 'errors']);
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
        onError: (e) => {
          pushAlert({ variant: 'error', title: messageFor(e, t) });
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
        onError: (e) => {
          pushAlert({ variant: 'error', title: messageFor(e, t) });
        },
      },
    );
  }

  // ── Loading state ────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <FormDialog
        open={open}
        onClose={handleClose}
        title={t('settings:connectors.delete.title')}
        footer={null}
      >
        <div className="flex items-center justify-center py-6" aria-label={t('common:status.loading')}>
          <span className="animate-spin h-5 w-5 rounded-full border-2 border-border border-t-foreground" aria-hidden="true" />
        </div>
      </FormDialog>
    );
  }

  // ── Branch 1 — no dependents ─────────────────────────────────────────────────

  if (!hasDependents) {
    return (
      <FormDialog
        open={open}
        onClose={handleClose}
        title={
          <span className="flex items-center gap-2">
            <Trash2 size={18} aria-hidden="true" className="text-destructive" />
            {t('settings:connectors.delete.title')}
          </span>
        }
        description={t('settings:connectors.delete.confirm', { name: instance.name })}
        footer={
          <>
            <CancelButton type="button" onClick={handleClose} disabled={deleteMutation.isPending}>
              {t('common:actions.cancel')}
            </CancelButton>
            <DeleteButton
              type="button"
              onClick={handleStandardDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? t('common:actions.deleting') : t('common:actions.delete')}
            </DeleteButton>
          </>
        }
        size="md"
      >
        <div />
      </FormDialog>
    );
  }

  // ── Branch 2 — dependents exist, user is NOT admin ────────────────────────────

  if (!canAdmin) {
    return (
      <FormDialog
        open={open}
        onClose={handleClose}
        title={
          <span className="flex items-center gap-2">
            <AlertTriangle size={18} aria-hidden="true" className="text-amber-500" />
            {t('admin:dependencyGraph.dependents.blockedTitle')}
          </span>
        }
        description={t('admin:dependencyGraph.dependents.blocked', { count: deps.length })}
        footer={
          <CancelButton type="button" onClick={handleClose}>
            {t('common:actions.close')}
          </CancelButton>
        }
        size="md"
      >
        <ul className="ml-1 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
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
      </FormDialog>
    );
  }

  // ── Branch 3 — dependents exist, user IS admin ────────────────────────────────

  return (
    <FormDialog
      open={open}
      onClose={handleClose}
      title={
        <span className="flex items-center gap-2">
          <AlertTriangle size={18} aria-hidden="true" className="text-destructive" />
          {t('admin:dependencyGraph.dependents.forceTitle', { name: instance.name })}
        </span>
      }
      description={t('admin:dependencyGraph.dependents.forceDescription', { count: deps.length })}
      footer={
        <>
          <CancelButton type="button" onClick={handleClose} disabled={deleteMutation.isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <DeleteButton
            type="button"
            onClick={handleForceDelete}
            disabled={typedName !== instance.name || deleteMutation.isPending}
          >
            {deleteMutation.isPending
              ? t('common:actions.deleting')
              : t('admin:dependencyGraph.dependents.forceDeleteButton', { count: deps.length })}
          </DeleteButton>
        </>
      }
      size="md"
    >
      <>
        <ul className="ml-1 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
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
          <label htmlFor="confirm-name" className="text-sm font-medium">
            {t('admin:dependencyGraph.dependents.confirmType')}
          </label>
          <Input
            id="confirm-name"
            type="text"
            value={typedName}
            onChange={(e) => { setTypedName(e.target.value); }}
            placeholder={instance.name}
            aria-label={t('admin:dependencyGraph.dependents.confirmType')}
          />
        </div>
      </>
    </FormDialog>
  );
}
