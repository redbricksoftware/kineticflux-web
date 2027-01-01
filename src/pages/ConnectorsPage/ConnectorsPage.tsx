import { useState, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useCatalog } from '@/api/connectors/useCatalog';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { useConnectorUsage } from '@/api/connectors/useConnectorUsage';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import {
  PageHeader,
  PrimaryButton,
  LoadingState,
  EmptyState,
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';
import { ConnectorInstanceRow } from './ConnectorInstanceRow';
import { ConnectorInstanceFormDialog } from './ConnectorInstanceFormDialog';
import { DeleteConnectorInstanceModal } from '@/modals/DeleteConnectorInstanceModal';

export function ConnectorsPage() {
  const { t } = useTranslation(['settings', 'common']);
  const orgIdOrNull = useActiveOrgId();
  const orgId = orgIdOrNull ?? '';
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission(orgId, PermissionENUM.CONNECTOR_MANAGE);

  const { data: catalog = [], isLoading: catalogLoading } = useCatalog();
  const query = useConnectorInstances(orgId);
  const { data: instances, isLoading: instancesLoading, isError } = query;
  const { data: usageList, isLoading: usageLoading } = useConnectorUsage(orgId);
  const usageById = useMemo(
    () => new Map((usageList ?? []).map((u) => [u.connectorInstanceId, u])),
    [usageList],
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingInstance, setEditingInstance] = useState<ConnectorInstanceRowDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConnectorInstanceRowDTO | null>(null);

  const isLoading = catalogLoading || instancesLoading;

  function handleAddClick() {
    setEditingInstance(null);
    setFormOpen(true);
  }

  function handleEditClick(instance: ConnectorInstanceRowDTO) {
    setEditingInstance(instance);
    setFormOpen(true);
  }

  function handleFormClose() {
    setFormOpen(false);
    setEditingInstance(null);
  }

  // CredentialModal (mounted by ConnectorInstanceFormDialog) owns the network
  // call now — onSaved fires AFTER svc has persisted the create or update, so
  // the parent only needs to close the dialog. Instance-list invalidation is
  // handled inside useCreateConnectorInstance / useUpdateConnectorInstanceForVendor.
  function handleSaved() {
    handleFormClose();
  }

  return (
    <div>
      <PageHeader
        title={t('settings:connectors.page.title')}
        description={t('settings:connectors.page.description')}
        actions={
          canManage ? (
            <PrimaryButton onClick={handleAddClick}>
              <Plus size={14} className="mr-1.5" />
              {t('settings:connectors.addConnector')}
            </PrimaryButton>
          ) : undefined
        }
      />

      {isLoading && (
        <LoadingState label={t('common:status.loading')} />
      )}

      <RefreshFailed query={query} />
      {isError && !instances && <LoadFailed query={query} title={t('settings:connectors.errorLoad')} />}

      {!isLoading && instances?.length === 0 && (
        <EmptyState
          title={t('settings:connectors.empty.description')}
          action={
            canManage ? (
              <PrimaryButton onClick={handleAddClick}>
                <Plus size={14} className="mr-1.5" />
                {t('settings:connectors.addConnector')}
              </PrimaryButton>
            ) : undefined
          }
        />
      )}

      {instances && instances.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('common:label.name')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('common:label.type')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:connectors.column.auth')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:connectors.column.usedBy')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.list.column.lastUsed')}</th>
                <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">{t('common:label.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {instances.map((instance) => (
                <ConnectorInstanceRow
                  key={instance.connectorInstanceId}
                  instance={instance}
                  usage={usageById.get(instance.connectorInstanceId)}
                  usageLoading={usageLoading}
                  canManage={canManage}
                  onEdit={handleEditClick}
                  onDelete={setDeleteTarget}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConnectorInstanceFormDialog
        open={formOpen}
        orgId={orgId}
        catalog={catalog}
        editing={editingInstance}
        onClose={handleFormClose}
        onSaved={handleSaved}
      />

      {deleteTarget && (
        <DeleteConnectorInstanceModal
          open={deleteTarget !== null}
          orgId={orgId}
          instance={deleteTarget}
          onClose={() => { setDeleteTarget(null); }}
        />
      )}
    </div>
  );
}
