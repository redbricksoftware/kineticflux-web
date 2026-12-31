import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useConnectorInstanceDependents } from '@/api/dependency-graph/useDependents';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import {
  dependentFlowsOf,
  inUseConnectorFlowsOf,
  type InUseConnectorFlowDTO,
} from '@/api/dependency-graph/dependentFlowsOf';
import { messageFor } from '@/lib/httpError';
import { DependentsDeleteDialog } from '@/modals/DependentsDeleteDialog';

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

  const [prevInstanceId, setPrevInstanceId] = useState(instance.connectorInstanceId);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [inUseFlows, setInUseFlows] = useState<InUseConnectorFlowDTO[]>([]);
  if (instance.connectorInstanceId !== prevInstanceId) {
    setPrevInstanceId(instance.connectorInstanceId);
    setDeleteError(null);
    setInUseFlows([]);
  }

  const dependents = useConnectorInstanceDependents(orgId, instance.connectorInstanceId);
  const deleteMutation = useDeleteConnectorInstance(orgId);

  function handleClose() {
    setDeleteError(null);
    setInUseFlows([]);
    onClose();
  }

  function deleteErrorOf(e: unknown): string {
    const blocking = inUseConnectorFlowsOf(e);
    return blocking ? t('settings:connectors.delete.inUseError', { count: blocking.length }) : messageFor(e, t);
  }

  function onStandardDelete() {
    setDeleteError(null);
    setInUseFlows([]);
    deleteMutation.mutate(
      { connectorInstanceId: instance.connectorInstanceId },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:connectors.deleted') });
          handleClose();
        },
        onError: (e) => {
          if (dependentFlowsOf(e)) return; // the dialog shows them now
          setInUseFlows(inUseConnectorFlowsOf(e) ?? []);
          setDeleteError(deleteErrorOf(e));
        },
      },
    );
  }

  function onForceDelete() {
    setDeleteError(null);
    setInUseFlows([]);
    deleteMutation.mutate(
      { connectorInstanceId: instance.connectorInstanceId, force: true },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:connectors.deleted') });
          handleClose();
        },
        onError: (e) => {
          setInUseFlows(inUseConnectorFlowsOf(e) ?? []);
          setDeleteError(deleteErrorOf(e));
        },
      },
    );
  }

  return (
    <DependentsDeleteDialog
      open={open}
      onClose={handleClose}
      dependents={dependents}
      canAdmin={canAdmin}
      targetName={instance.name}
      deleteTitle={t('settings:connectors.delete.title')}
      deleteConfirmDescription={t('settings:connectors.delete.confirm', { name: instance.name })}
      isPending={deleteMutation.isPending}
      deleteError={deleteError}
      inUseFlows={inUseFlows}
      onStandardDelete={onStandardDelete}
      onForceDelete={onForceDelete}
    />
  );
}
