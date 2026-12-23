import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  Badge,
  DataTable,
  type DataTableColumn,
  PageHeader,
  SecondaryButton,
  TablePagination,
  RefreshFailed,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {
  CONNECTED_APPS_PAGE_SIZE,
  type ConnectedApp,
  useConnectedApps,
  useDisconnectApp,
} from '@/api/connected-apps/useConnectedApps';
import { formatDateOnly } from '@/i18n/formatters';
import { useAlertStore } from '@/stores/alertStore';

/**
 * The apps connected to MCP servers, and how to cut one off (D18): under
 * /settings those of the signed-in user, under an organization's settings those
 * of all its members.
 */
export function ConnectedAppsPage() {
  const { t } = useTranslation('settings');
  const { orgId } = useParams<{ orgId: string }>();
  const pushAlert = useAlertStore((s) => s.push);
  const [requestedPage, setPage] = useState(1);
  const [target, setTarget] = useState<ConnectedApp | null>(null);
  const query = useConnectedApps(orgId, requestedPage);
  const { data, isLoading, isError } = query;
  const disconnect = useDisconnectApp(orgId);

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / CONNECTED_APPS_PAGE_SIZE));
  // Disconnecting the last app of the last page takes that page away.
  if (data && requestedPage > totalPages) setPage(totalPages);

  async function onConfirm() {
    if (!target) return;
    try {
      await disconnect.mutateAsync(target.consentGrantId);
      pushAlert({ variant: 'success', title: t('connectedApps.disconnected', { app: target.clientName }) });
    } catch {
      // The global MutationCache.onError sink says why.
    }
    setTarget(null);
  }

  const columns: DataTableColumn<ConnectedApp>[] = [
    {
      key: 'app',
      label: t('connectedApps.column.app'),
      render: (a) => <span className="font-medium text-fg">{a.clientName}</span>,
    },
    orgId
      ? {
          key: 'user',
          label: t('connectedApps.column.user'),
          render: (a) => (
            <>
              <div>{a.user.name}</div>
              <div className="text-xs text-muted-fg">{a.user.emailOrUserName}</div>
            </>
          ),
        }
      : { key: 'organizationName', label: t('connectedApps.column.organization') },
    { key: 'serverName', label: t('connectedApps.column.server') },
    {
      key: 'scopes',
      label: t('connectedApps.column.scopes'),
      render: (a) => (
        <div className="flex flex-wrap gap-1">
          {a.scopes.map((scope) => (
            <Badge key={scope}>{scope}</Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'grantedAt',
      label: t('connectedApps.column.connected'),
      render: (a) => <span className="text-muted-fg">{formatDateOnly(a.grantedAt)}</span>,
    },
    {
      key: 'actions',
      label: '',
      render: (a) => (
        <SecondaryButton
          type="button"
          onClick={() => setTarget(a)}
          aria-label={
            orgId
              ? t('connectedApps.disconnectForUserAriaLabel', { app: a.clientName, user: a.user.name, server: a.serverName })
              : t('connectedApps.disconnectAriaLabel', { app: a.clientName, server: a.serverName })
          }
        >
          {t('connectedApps.disconnect')}
        </SecondaryButton>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('connectedApps.title')}
        description={t(orgId ? 'connectedApps.description.organization' : 'connectedApps.description.own')}
      />
      <p className="text-sm text-muted-fg">{t('connectedApps.unverified')}</p>
      <RefreshFailed query={query} />
      {isError && !data ? (
        <div role="alert" className="rounded-md border border-border bg-bg p-4 text-sm text-muted-fg">
          {t('connectedApps.loadError')}
        </div>
      ) : (
        <DataTable<ConnectedApp>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(a) => a.consentGrantId}
          isLoading={isLoading}
          emptyState={t('connectedApps.empty')}
        />
      )}
      {totalPages > 1 && <TablePagination page={requestedPage} totalPages={totalPages} onPageChange={setPage} />}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => {
          if (!o) setTarget(null);
        }}
        title={t('connectedApps.confirm.title')}
        description={
          target ? t('connectedApps.confirm.description', { app: target.clientName, server: target.serverName }) : undefined
        }
        confirmLabel={t('connectedApps.disconnect')}
        confirmVariant="destructive"
        onConfirm={onConfirm}
        isPending={disconnect.isPending}
      />
    </div>
  );
}
