import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateFlow } from '@/api/flows/useUpdateFlow';
import { useDeleteFlow } from '@/api/flows/useDeleteFlow';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { DeleteFlowDialog } from './DeleteFlowDialog';

export interface SettingsTabProps {
  organizationId: string;
  flowId: string;
  flowName: string;
  flowFailureContact: string | null;
}

export function SettingsTab({ organizationId, flowId, flowName, flowFailureContact }: SettingsTabProps) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const [value, setValue] = useState(flowFailureContact ?? '');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const updateFlow = useUpdateFlow(organizationId, flowId);
  const deleteFlow = useDeleteFlow(organizationId, flowId);
  const pushAlert = useAlertStore((s) => s.push);
  const canDelete = useAuthStore((s) => s.hasPermission(organizationId, PermissionENUM.FLOW_DELETE));

  async function onSave() {
    const trimmed = value.trim();
    const next: string | null = trimmed === '' ? null : trimmed;
    if (next !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      pushAlert({ variant: 'error', title: t('settings.tab.settings.invalidEmail') });
      return;
    }
    try {
      await updateFlow.mutateAsync({ flowFailureContact: next });
      pushAlert({ variant: 'success', title: t('settings.tab.settings.saved') });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('settings.tab.settings.saved');
      pushAlert({ variant: 'error', title: msg });
    }
  }

  async function onDeleteConfirm() {
    try {
      await deleteFlow.mutateAsync();
      pushAlert({ variant: 'success', title: t('settings.tab.settings.deleteModal.deleted') });
      setDeleteOpen(false);
      void navigate(`/organizations/${organizationId}/flows`);
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        // Already gone — treat as success
        pushAlert({ variant: 'success', title: t('settings.tab.settings.deleteModal.deleted') });
        setDeleteOpen(false);
        void navigate(`/organizations/${organizationId}/flows`);
      } else {
        pushAlert({ variant: 'error', title: t('settings.tab.settings.deleteModal.errorGeneric') });
      }
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-fg">
        {t('settings.tab.settings.header')}{' '}
        <strong>{t('settings.tab.settings.emailWarning')}</strong>
      </p>

      <div className="space-y-2">
        <Label htmlFor="flow-failure-contact">{t('settings.tab.settings.failureContact.label')}</Label>
        <Input
          id="flow-failure-contact"
          type="email"
          placeholder={t('settings.tab.settings.failureContact.placeholder')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="text-xs text-muted-fg">
          {t('settings.tab.settings.failureContact.hint')}
        </p>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" type="button" onClick={() => setValue('')}>
          {t('settings.tab.settings.clear')}
        </Button>
        <Button type="button" onClick={() => void onSave()} disabled={updateFlow.isPending}>
          {t('settings.tab.settings.save')}
        </Button>
      </div>

      {canDelete && (
        <div className="border-t border-destructive/30 pt-4 mt-4 space-y-2">
          <div className="text-sm font-medium text-destructive">
            {t('settings.tab.settings.dangerZone.title')}
          </div>
          <div className="text-sm font-semibold">
            {t('settings.tab.settings.dangerZone.deleteHeader')}
          </div>
          <p className="text-xs text-muted-fg">
            {t('settings.tab.settings.dangerZone.deleteBody')}
          </p>
          <div className="flex justify-end pt-1">
            <Button variant="destructive" type="button" onClick={() => setDeleteOpen(true)}>
              {t('settings.tab.settings.dangerZone.deleteButton')}
            </Button>
          </div>
        </div>
      )}

      <DeleteFlowDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        flowName={flowName}
        pending={deleteFlow.isPending}
        onConfirm={() => void onDeleteConfirm()}
      />
    </div>
  );
}
