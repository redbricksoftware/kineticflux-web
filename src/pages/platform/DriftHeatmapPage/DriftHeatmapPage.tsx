import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDrift, type PlatformDriftRow } from '@/api/platform/useDrift';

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

  if (isLoading) return <div className="text-sm text-muted-fg">{t('common.loading')}</div>;
  if (isError) return <div className="text-sm text-red-600">{t('common.error')}</div>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('drift.title')}</h1>
      {grouped.length === 0 ? (
        <div className="text-sm text-muted-fg">{t('drift.empty')}</div>
      ) : (
        <div className="space-y-3">
          {grouped.map(([orgId, info]) => (
            <details key={orgId} open className="rounded border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {info.name}
                {info.externalOrgId && (
                  <span className="ml-2 text-xs text-muted-fg">({info.externalOrgId})</span>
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
                      <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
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
        <button
          onClick={() => fetchNextPage()}
          disabled={isFetchingNextPage}
          className="rounded border px-3 py-1 text-sm"
        >
          {isFetchingNextPage ? t('common.loading') : t('common.loadMore')}
        </button>
      )}
    </div>
  );
}
