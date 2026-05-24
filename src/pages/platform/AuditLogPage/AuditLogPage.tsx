import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useAuditLog, type AuditLogFilters } from '@/api/platform/useAuditLog';

export function AuditLogPage() {
  const { t } = useTranslation('platform');
  const [searchParams, setSearchParams] = useSearchParams();
  const impersonationSessionId = searchParams.get('impersonationSessionId') ?? undefined;
  const [filters, setFilters] = useState<AuditLogFilters>({ impersonationSessionId });
  const [actorInput, setActorInput] = useState('');
  const [orgInput, setOrgInput] = useState('');
  const [actionInput, setActionInput] = useState('');

  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useAuditLog(filters);

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

  function applyFilters() {
    setFilters({
      actorUserId: actorInput.trim() || undefined,
      targetOrgId: orgInput.trim() || undefined,
      action: actionInput.trim() || undefined,
      impersonationSessionId: filters.impersonationSessionId,
    });
  }

  function clearFilters() {
    setActorInput('');
    setOrgInput('');
    setActionInput('');
    setFilters({ impersonationSessionId: filters.impersonationSessionId });
  }

  function clearImpersonationFilter() {
    setFilters((prev) => ({ ...prev, impersonationSessionId: undefined }));
    const next = new URLSearchParams(searchParams);
    next.delete('impersonationSessionId');
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('auditLog.title')}</h1>

      {filters.impersonationSessionId && (
        <div
          data-testid="audit-log-impersonation-pill"
          className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100"
        >
          <span>
            {t('auditLog.filterPill.session', {
              sessionId: filters.impersonationSessionId.slice(0, 8),
            })}
          </span>
          <button
            type="button"
            aria-label={t('auditLog.filterPill.clearAriaLabel')}
            onClick={clearImpersonationFilter}
            className="rounded-full px-1.5 py-0.5 font-medium hover:bg-amber-100 dark:hover:bg-amber-800/50"
          >
            {t('auditLog.clear')}
          </button>
        </div>
      )}

      {/* Filter inputs */}
      <div className="flex flex-wrap gap-3 rounded border p-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-fg">{t('auditLog.col.actor')}</label>
          <input
            type="text"
            value={actorInput}
            onChange={(e) => setActorInput(e.target.value)}
            className="rounded border px-2 py-1 text-sm"
            placeholder="User ID"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-fg">{t('auditLog.col.target')}</label>
          <input
            type="text"
            value={orgInput}
            onChange={(e) => setOrgInput(e.target.value)}
            className="rounded border px-2 py-1 text-sm"
            placeholder="Org ID"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-fg">{t('auditLog.col.action')}</label>
          <input
            type="text"
            value={actionInput}
            onChange={(e) => setActionInput(e.target.value)}
            className="rounded border px-2 py-1 text-sm"
            placeholder="e.g. org.created"
          />
        </div>
        <div className="flex items-end gap-2">
          <button
            onClick={applyFilters}
            className="rounded border bg-primary px-3 py-1 text-sm text-primary-fg"
          >
            {t('common.loadMore')}
          </button>
          <button onClick={clearFilters} className="rounded border px-3 py-1 text-sm">
            {t('auditLog.clear')}
          </button>
        </div>
      </div>

      {isLoading && <div className="text-sm text-muted-fg">{t('common.loading')}</div>}
      {isError && <div className="text-sm text-red-600">{t('common.error')}</div>}

      {!isLoading && !isError && rows.length === 0 && (
        <div className="text-sm text-muted-fg">{t('auditLog.empty')}</div>
      )}

      {!isLoading && !isError && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-fg">
                <th className="pb-2 pr-3">{t('auditLog.col.when')}</th>
                <th className="pb-2 pr-3">{t('auditLog.col.actor')}</th>
                <th className="pb-2 pr-3">{t('auditLog.col.action')}</th>
                <th className="pb-2 pr-3">{t('auditLog.col.target')}</th>
                <th className="pb-2 pr-3">{t('auditLog.col.metadata')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t align-top">
                  <td className="py-2 pr-3 text-xs">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-3 text-xs">{r.actorUserId}</td>
                  <td className="py-2 pr-3 text-xs">{r.action}</td>
                  <td className="py-2 pr-3 text-xs">
                    {r.targetOrgId ??
                      (r.targetResourceType && r.targetResourceId
                        ? `${r.targetResourceType}:${r.targetResourceId}`
                        : '—')}
                  </td>
                  <td className="py-2 pr-3 text-xs">
                    <pre className="text-[10px] whitespace-pre-wrap">
                      {r.metadata ? JSON.stringify(r.metadata, null, 2) : ''}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
