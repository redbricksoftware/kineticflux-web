import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/permission.enum';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useSecretRefDependents } from '@/api/dependency-graph/useDependents';
import { useDeleteSecretRef } from '@/api/secret-refs/useSecretRefs';
import { dependentFlowsOf } from '@/api/dependency-graph/dependentFlowsOf';
import { messageFor, structuredServerCodeOf } from '@/lib/httpError';
import { DependentsDeleteDialog } from '@/modals/DependentsDeleteDialog';
import type { PlatformSecretPurpose } from '@/pages/SecretsPage/secretOrigin';

export interface DeleteSecretRefModalTarget {
  secretRefId: string;
  name: string;
  purpose?: PlatformSecretPurpose | null;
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

  const [prevSecretRefId, setPrevSecretRefId] = useState(target.secretRefId);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  if (target.secretRefId !== prevSecretRefId) {
    setPrevSecretRefId(target.secretRefId);
    setDeleteError(null);
  }

  const dependents = useSecretRefDependents(orgId, target.secretRefId);
  const deleteMutation = useDeleteSecretRef(orgId);

  function handleClose() {
    setDeleteError(null);
    onClose();
  }

  function deleteErrorOf(e: unknown): string {
    if (structuredServerCodeOf(e) === 'SECRET_IN_USE' && target.purpose) {
      return t(`settings:secrets.delete.inUseBy.${target.purpose}`);
    }
    return messageFor(e, t);
  }

  function onStandardDelete() {
    setDeleteError(null);
    deleteMutation.mutate(
      { secretRefId: target.secretRefId },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:secrets.deleted') });
          handleClose();
        },
        onError: (e) => {
          if (dependentFlowsOf(e)) return; // the dialog shows them now
          const msg = deleteErrorOf(e);
          setDeleteError(msg);
          pushAlert({ variant: 'error', title: msg });
        },
      },
    );
  }

  function onForceDelete() {
    setDeleteError(null);
    deleteMutation.mutate(
      { secretRefId: target.secretRefId, force: true },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('settings:secrets.deleted') });
          handleClose();
        },
        onError: (e) => {
          const msg = deleteErrorOf(e);
          setDeleteError(msg);
          pushAlert({ variant: 'error', title: msg });
        },
      },
    );
  }

  const confirmDescription = target.purpose
    ? t('settings:secrets.delete.confirmPlatform', {
        name: target.name,
        purpose: t(`settings:secrets.platform.purpose.${target.purpose}`),
      })
    : t('settings:secrets.delete.confirm', { name: target.name });

  return (
    <DependentsDeleteDialog
      open={open}
      onClose={handleClose}
      dependents={dependents}
      canAdmin={canAdmin}
      targetName={target.name}
      deleteTitle={t('settings:secrets.delete.title')}
      deleteConfirmDescription={confirmDescription}
      isPending={deleteMutation.isPending}
      deleteError={deleteError}
      onStandardDelete={onStandardDelete}
      onForceDelete={onForceDelete}
    />
  );
}
