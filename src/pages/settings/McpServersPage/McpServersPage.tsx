import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { PrimaryButton, SecondaryButton, PageHeader, EmptyState, ErrorState, LoadingState, DangerConfirmDialog } from '@/components/ui';
import { useMcpServers } from '@/api/mcp-servers/useMcpServers';
import { useUpdateMcpServer, useDeleteMcpServer } from '@/api/mcp-servers/useMcpServerMutations';
import type { McpServerResponseDTO } from '@/api/mcp-servers';
import { sortMcpServers } from './mcpServerUtils';
import { McpServerCard } from './McpServerCard';
import { CreateMcpServerModal } from './CreateMcpServerModal';

export function McpServersPage() {
  const { t } = useTranslation(['mcp-servers', 'common', 'settings']);
  const orgId = useActiveOrgId() ?? '';
  const has = useAuthStore((s) => s.hasPermission);
  const pushAlert = useAlertStore((s) => s.push);
  const navigate = useNavigate();

  const { data: servers, isLoading, isError, refetch } = useMcpServers(orgId);
  const updateMutation = useUpdateMcpServer(orgId);
  const deleteMutation = useDeleteMcpServer(orgId);

  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<McpServerResponseDTO | null>(null);

  const canManage = has(orgId, PermissionENUM.MCP_SERVER_MANAGE);
  const sorted = servers ? sortMcpServers(servers) : [];

  const handleOpen = (mcpServerId: string) => {
    navigate(mcpServerId);
  };

  const handleToggleEnabled = (server: McpServerResponseDTO, next: boolean) => {
    updateMutation.mutate(
      { mcpServerId: server.mcpServerId, body: { isEnabled: next } },
      {
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  const handleDeleteConfirm = () => {
    if (!deleteTarget) return;
    deleteMutation.mutate(deleteTarget.mcpServerId, {
      onSuccess: () => setDeleteTarget(null),
      onError: (err: unknown) => {
        pushAlert({ variant: 'error', title: messageFor(err, t) });
        setDeleteTarget(null);
      },
    });
  };

  if (isLoading) {
    return <LoadingState label={t('common:status.loading')} />;
  }

  if (isError && !servers) {
    return (
      <ErrorState
        title={t('couldNotLoad')}
        action={<SecondaryButton type="button" onClick={() => void refetch()}>{t('settings:state.retry')}</SecondaryButton>}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          canManage && sorted.length > 0 ? (
            <PrimaryButton onClick={() => setShowCreate(true)}>{t('create')}</PrimaryButton>
          ) : undefined
        }
      />

      {sorted.length === 0 && (
        <EmptyState
          title={t('emptyTitle')}
          description={t('emptyDescription')}
          action={
            canManage ? (
              <PrimaryButton onClick={() => setShowCreate(true)}>{t('createFirst')}</PrimaryButton>
            ) : undefined
          }
        />
      )}

      <div className="space-y-3">
        {sorted.map((server) => (
          <McpServerCard
            key={server.mcpServerId}
            server={server}
            canManage={canManage}
            onOpen={handleOpen}
            onToggleEnabled={handleToggleEnabled}
            onDelete={setDeleteTarget}
          />
        ))}
      </div>

      <CreateMcpServerModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        orgId={orgId}
        onCreated={(server) => {
          navigate(server.mcpServerId);
        }}
      />

      <DangerConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title={t('confirm.delete.title')}
        description={deleteTarget ? t('confirm.delete.body', { name: deleteTarget.name }) : ''}
        confirmLabel={t('confirm.delete.confirmLabel')}
        cancelLabel={t('confirm.delete.cancelLabel')}
        busy={deleteMutation.isPending}
      />
    </div>
  );
}
