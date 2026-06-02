import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDrift, type PlatformDriftRow } from '@/api/platform/useDrift';
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  SecondaryButton,
} from '@/components/ui';

export function DriftHeatmapPage() {
  const { t } = useTranslation('platform');
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useDrift();

  const rows = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const grouped = useMemo(() => {
    const m = new Map<string, { name: string; externalOrgId: string | null; rows: PlatformDriftRow[] }>();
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
      <PageHeader title={t('drift.title')} />
      {grouped.length === 0 ? (
        <EmptyState title={t('drift.empty')} />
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
              <ul className="mt-2 space-y-1 text-sm">
                {info.rows.map((r) => (
                  <li key={`${r.flowId}-${r.vertexId}`} className="flex items-center justify-between">
                    <span>
                      {r.flowName} →{' '}
                      <code className="text-xs">{r.componentName}</code>
                    </span>
                    <span className="text-xs">
                      {t('drift.row.currentVs', { cur: r.currentVersion, latest: r.latestVersion })}
                      <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-900/30 dark:text-amber-100">
                        {t('drift.row.versionsBehind', { n: r.versionsBehind })}
                      </span>
                    </span>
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
