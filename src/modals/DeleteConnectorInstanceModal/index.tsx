import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useConnectorInstanceDependents } from '@/api/dependency-graph/useDependents';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import { dependentFlowsOf } from '@/api/dependency-graph/dependentFlowsOf';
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

  const dependents = useConnectorInstanceDependents(orgId, instance.connectorInstanceId);
  const deleteMutation = useDeleteConnectorInstance(orgId);

  function onStandardDelete() {
    deleteMutation.mutate(
      { connectorInstanceId: instance.connectorInstanceId },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:connectors.deleted') });
          onClose();
        },
        onError: (e) => {
          if (dependentFlowsOf(e)) return; // the dialog shows them now
          pushAlert({ variant: 'error', title: messageFor(e, t) });
        },
      },
    );
  }

  function onForceDelete() {
    deleteMutation.mutate(
      { connectorInstanceId: instance.connectorInstanceId, force: true },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:connectors.deleted') });
          onClose();
        },
        onError: (e) => {
          pushAlert({ variant: 'error', title: messageFor(e, t) });
        },
      },
    );
  }

  return (
    <DependentsDeleteDialog
      open={open}
      onClose={onClose}
      dependents={dependents}
      canAdmin={canAdmin}
      targetName={instance.name}
      deleteTitle={t('settings:connectors.delete.title')}
      deleteConfirmDescription={t('settings:connectors.delete.confirm', { name: instance.name })}
      isPending={deleteMutation.isPending}
      onStandardDelete={onStandardDelete}
      onForceDelete={onForceDelete}
    />
  );
}
