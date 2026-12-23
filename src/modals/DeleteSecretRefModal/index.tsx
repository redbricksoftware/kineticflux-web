import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useSecretRefDependents } from '@/api/dependency-graph/useDependents';
import { useDeleteSecretRef } from '@/api/secret-refs/useSecretRefs';
import { dependentFlowsOf } from '@/api/dependency-graph/dependentFlowsOf';
import { messageFor } from '@/lib/httpError';
import { DependentsDeleteDialog } from '@/modals/DependentsDeleteDialog';

export interface DeleteSecretRefModalTarget {
  secretRefId: string;
  name: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  orgId: string;
  target: DeleteSecretRefModalTarget;
}

export function DeleteSecretRefModal({ open, onClose, orgId, target }: Props) {
  const { t } = useTranslation(['settings', 'admin', 'common', 'errors']);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAdmin = hasPermission(orgId, PermissionENUM.ORG_DEPENDENCY_GRAPH_ADMIN);
  const pushAlert = useAlertStore((s) => s.push);

  const dependents = useSecretRefDependents(orgId, target.secretRefId);
  const deleteMutation = useDeleteSecretRef(orgId);

  function onStandardDelete() {
    deleteMutation.mutate(
      { secretRefId: target.secretRefId },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:secrets.deleted') });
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
      { secretRefId: target.secretRefId, force: true },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:secrets.deleted') });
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
      targetName={target.name}
      deleteTitle={t('settings:secrets.delete.title')}
      deleteConfirmDescription={t('settings:secrets.delete.confirm', { name: target.name })}
      isPending={deleteMutation.isPending}
      onStandardDelete={onStandardDelete}
      onForceDelete={onForceDelete}
    />
  );
}
