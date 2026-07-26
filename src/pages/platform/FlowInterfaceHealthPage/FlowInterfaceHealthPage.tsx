import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useFlowInterfaceHealth,
  type PlatformFlowInterfaceHealthRow,
} from '@/api/platform/useFlowInterfaceHealth';
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  SecondaryButton,
} from '@/components/ui';

/**
 * Platform-admin inventory of flows whose published interface stopped deriving
 * to a schema. Read-only — the fix is the owning org editing its
 * FlowInputTrigger and republishing. Rows carry impact flags because an
 * underivable interface with a live schedule or an MCP server behind it is an
 * ongoing outage, while one with neither is only latent.
 */
export function FlowInterfaceHealthPage() {
  const { t } = useTranslation('platform');
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useFlowInterfaceHealth();

  const rows = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const grouped = useMemo(() => {
    const m = new Map<
      string,
      { name: string; externalOrgId: string | null; rows: PlatformFlowInterfaceHealthRow[] }
    >();
    for (const r of rows) {
      const k = r.organizationId;
      if (!m.has(k)) m.set(k, { name: r.organizationName, externalOrgId: r.externalOrgId, rows: [] });
      m.get(k)!.rows.push(r);
    }
    return Array.from(m.entries());
  }, [rows]);

  if (isLoading) return <LoadingState label={t('common.loading')} />;
  if (isError) return <ErrorState title={t('common.error')} />;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('flowInterfaceHealth.title')}
        description={t('flowInterfaceHealth.description')}
      />
      {grouped.length === 0 ? (
        <EmptyState title={t('flowInterfaceHealth.empty')} />
      ) : (
        <div className="space-y-3">
          {grouped.map(([orgId, info]) => (
            <details key={orgId} open className="rounded border border-zinc-200 p-3 dark:border-white/10">
              <summary className="cursor-pointer text-sm font-medium">
                {info.name}
                {info.externalOrgId && (
                  <span className="ml-2 text-xs text-zinc-500">({info.externalOrgId})</span>
                )}
              </summary>
              <ul className="mt-2 space-y-2 text-sm">
                {info.rows.map((r) => (
                  <li key={r.flowId} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.flowName}</span>
                      {r.hasEnabledSchedule && (
                        <span className="inline-block rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800 dark:bg-red-900/30 dark:text-red-100">
                          {t('flowInterfaceHealth.row.scheduleBlocked')}
                        </span>
                      )}
                      {r.affectedMcpServerCount > 0 && (
                        <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-100">
                          {t('flowInterfaceHealth.row.mcpToolMissing', {
                            count: r.affectedMcpServerCount,
                          })}
                        </span>
                      )}
                    </div>
                    <code className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {r.detail}
                    </code>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      {hasNextPage && (
        <SecondaryButton
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetchingNextPage}
        >
          {isFetchingNextPage ? t('common.loading') : t('common.loadMore')}
        </SecondaryButton>
      )}
    </div>
  );
}
