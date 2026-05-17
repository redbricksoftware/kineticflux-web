import { useState } from 'react';
import { Plug, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useCatalog } from '@/api/connectors/useCatalog';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { useConnectorUsage } from '@/api/connectors/useConnectorUsage';
import { useCreateConnectorInstance } from '@/api/connectors/useCreateConnectorInstance';
import { useUpdateConnectorInstance } from '@/api/connectors/useUpdateConnectorInstance';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO } from '@/api/connectors';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { ConnectorInstanceRow } from './ConnectorInstanceRow';
import { ConnectorInstanceFormDialog } from './ConnectorInstanceFormDialog';
import { ConnectorDeleteConfirmDialog } from './ConnectorDeleteConfirmDialog';

export function ConnectorsPage() {
  const { t } = useTranslation(['settings', 'common']);
  const orgIdOrNull = useActiveOrgId();
  const orgId = orgIdOrNull ?? '';
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission(orgId, PermissionENUM.CONNECTOR_MANAGE);

  const { data: catalog = [], isLoading: catalogLoading } = useCatalog();
  const { data: instances, isLoading: instancesLoading, isError } = useConnectorInstances(orgId);
  const { data: usageList, isLoading: usageLoading } = useConnectorUsage(orgId);
  const usageById = new Map((usageList ?? []).map((u) => [u.connectorInstanceId, u]));

  const createMutation = useCreateConnectorInstance(orgId);
  const updateMutation = useUpdateConnectorInstance(orgId);
  const deleteMutation = useDeleteConnectorInstance(orgId);

  const [formOpen, setFormOpen] = useState(false);
  const [editingInstance, setEditingInstance] = useState<ConnectorInstanceRowDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConnectorInstanceRowDTO | null>(null);

  const isLoading = catalogLoading || instancesLoading;
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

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

  async function handleCreate(dto: CreateConnectorInstanceDTO): Promise<void> {
    await createMutation.mutateAsync(dto);
  }

  async function handleUpdate(
    connectorInstanceId: string,
    dto: UpdateConnectorInstanceDTO,
  ): Promise<void> {
    await updateMutation.mutateAsync({ connectorInstanceId, body: dto });
  }

  return (
    <div>
      <PageHeader
        title={t('settings:connectors.page.title')}
        subtitle={t('settings:connectors.page.description')}
        action={
          canManage ? (
            <Button onClick={handleAddClick} size="sm">
              <Plus size={14} className="mr-1.5" />
              {t('settings:connectors.addConnector')}
            </Button>
          ) : undefined
        }
      />

      {isLoading && (
        <p className="text-sm text-muted-foreground mt-6">{t('common:status.loading')}</p>
      )}

      {!isLoading && isError && (
        <p className="text-sm text-destructive mt-6">
          {t('settings:connectors.errorLoad')}
        </p>
      )}

      {!isLoading && !isError && (!instances || instances.length === 0) && (
        <div className="mt-12 flex flex-col items-center gap-3 text-muted-foreground">
          <Plug size={32} strokeWidth={1.5} />
          <p className="text-sm text-center max-w-sm">
            {t('settings:connectors.empty.description')}
          </p>
          {canManage && (
            <Button onClick={handleAddClick} variant="outline" size="sm" className="mt-2">
              <Plus size={14} className="mr-1.5" />
              {t('settings:connectors.addConnector')}
            </Button>
          )}
        </div>
      )}

      {instances && instances.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('common:label.name')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('common:label.type')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:connectors.column.auth')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:connectors.column.usedBy')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.list.column.lastUsed')}</th>
                <th className="px-4 py-2.5" aria-label={t('common:label.actions')} />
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
        isSubmitting={isSubmitting}
        onClose={handleFormClose}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
      />

      <ConnectorDeleteConfirmDialog
        open={deleteTarget !== null}
        instance={deleteTarget}
        usage={deleteTarget ? usageById.get(deleteTarget.connectorInstanceId) : undefined}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        onDelete={async (id) => {
          await deleteMutation.mutateAsync(id);
          setDeleteTarget(null);
        }}
        onDisable={async (id) => {
          await updateMutation.mutateAsync({ connectorInstanceId: id, body: { enabled: false } });
          setDeleteTarget(null);
        }}
        isDeleting={deleteMutation.isPending}
        isDisabling={updateMutation.isPending}
      />
    </div>
  );
}
