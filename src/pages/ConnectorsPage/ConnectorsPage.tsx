import { useState } from 'react';
import { Plug, Plus } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useCatalog } from '@/api/connectors/useCatalog';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { useCreateConnectorInstance } from '@/api/connectors/useCreateConnectorInstance';
import { useUpdateConnectorInstance } from '@/api/connectors/useUpdateConnectorInstance';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO } from '@/api/connectors';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ConnectorInstanceRow } from './ConnectorInstanceRow';
import { ConnectorInstanceFormDialog } from './ConnectorInstanceFormDialog';

export function ConnectorsPage() {
  const orgIdOrNull = useActiveOrgId();
  const orgId = orgIdOrNull ?? '';
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission(orgId, PermissionENUM.CONNECTOR_MANAGE);

  const { data: catalog = [], isLoading: catalogLoading } = useCatalog();
  const { data: instances, isLoading: instancesLoading, isError } = useConnectorInstances(orgId);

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
        title="Connectors"
        subtitle="Configure SaaS connectors used by your flows for authentication."
        action={
          canManage ? (
            <Button onClick={handleAddClick} size="sm">
              <Plus size={14} className="mr-1.5" />
              Add Connector
            </Button>
          ) : undefined
        }
      />

      {isLoading && (
        <p className="text-sm text-muted-foreground mt-6">Loading…</p>
      )}

      {!isLoading && isError && (
        <p className="text-sm text-destructive mt-6">
          Failed to load connectors. Please refresh and try again.
        </p>
      )}

      {!isLoading && !isError && (!instances || instances.length === 0) && (
        <div className="mt-12 flex flex-col items-center gap-3 text-muted-foreground">
          <Plug size={32} strokeWidth={1.5} />
          <p className="text-sm text-center max-w-sm">
            No connectors configured. Add one to start using Slack, ADP, Stripe, and more in your flows.
          </p>
          {canManage && (
            <Button onClick={handleAddClick} variant="outline" size="sm" className="mt-2">
              <Plus size={14} className="mr-1.5" />
              Add Connector
            </Button>
          )}
        </div>
      )}

      {instances && instances.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Name</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Type</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Auth</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Last Used</th>
                <th className="px-4 py-2.5" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {instances.map((instance) => (
                <ConnectorInstanceRow
                  key={instance.connectorInstanceId}
                  instance={instance}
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

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete connector"
        description={`Delete "${deleteTarget?.name}"? Flows that reference this connector instance may fail until updated.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteMutation.mutateAsync(deleteTarget.connectorInstanceId);
            setDeleteTarget(null);
          }
        }}
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}
