import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useEventLog, type UseEventLogFilters } from '@/api/platform/useEventLog';

export function EventLogPage() {
  const { t } = useTranslation('platform');
  const [filters, setFilters] = useState<UseEventLogFilters>({});
  const { data, error, fetchNextPage, hasNextPage, isFetching, isLoading } = useEventLog(filters);

  if (error) {
    if ((error as { response?: { status?: number } })?.response?.status === 400) {
      return <div className="p-6 text-amber-700">{t('eventLog.tooBroad')}</div>;
    }
    return <div className="p-6 text-red-700">{(error as Error).message}</div>;
  }

  const items = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('eventLog.pageTitle')}</h1>
        <Link className="text-blue-600 underline text-sm" to="/platform/logs/tail">
          {t('eventLog.openTail')}
        </Link>
      </header>

      <FiltersBar value={filters} onChange={setFilters} />

      {isLoading && (
        <div className="text-sm text-muted-fg">{t('eventLog.loading')}</div>
      )}

      {!isLoading && items.length === 0 && (
        <div className="text-sm text-muted-fg mt-8">{t('eventLog.emptyState')}</div>
      )}

      {items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-fg border-b">
                <th className="pb-2 pr-3">{t('eventLog.columns.when')}</th>
                <th className="pb-2 pr-3">{t('eventLog.columns.event')}</th>
                <th className="pb-2 pr-3">{t('eventLog.columns.org')}</th>
                <th className="pb-2 pr-3">{t('eventLog.columns.actor')}</th>
                <th className="pb-2 pr-3">{t('eventLog.columns.status')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id} className="border-t align-top">
                  <td className="py-2 pr-3 text-xs whitespace-nowrap">
                    {new Date(row.occurredAt).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3 text-xs font-mono">{row.eventName}</td>
                  <td className="py-2 pr-3 text-xs">
                    {row.organization?.name ?? (
                      <span className="text-gray-400">{t('eventLog.platformPlaceholder')}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-xs">
                    {row.actor?.email ?? (
                      <span className="text-gray-400">{t('eventLog.systemPlaceholder')}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-xs">
                    <span className="px-2 py-0.5 rounded bg-gray-100 text-xs">
                      {t(`eventLog.redactionStatus.${row.redactionStatus}`)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasNextPage && (
        <button
          className="rounded border px-3 py-1 text-sm"
          onClick={() => fetchNextPage()}
          disabled={isFetching}
        >
          {isFetching ? t('eventLog.loading') : t('eventLog.loadMore')}
        </button>
      )}
    </div>
  );
}

interface FiltersBarProps {
  value: UseEventLogFilters;
  onChange: (v: UseEventLogFilters) => void;
}

function FiltersBar({ value, onChange }: FiltersBarProps) {
  const { t } = useTranslation('platform');

  return (
    <div className="flex flex-wrap gap-2 rounded border p-3">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-fg">{t('eventLog.filters.eventName')}</label>
        <input
          className="rounded border px-2 py-1 text-sm"
          placeholder={t('eventLog.filters.eventNamePlaceholder')}
          value={value.eventName ?? ''}
          onChange={(e) => onChange({ ...value, eventName: e.target.value || undefined })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-fg">{t('eventLog.filters.organization')}</label>
        <input
          className="rounded border px-2 py-1 text-sm"
          placeholder={t('eventLog.filters.orgUuidPlaceholder')}
          value={value.organizationId ?? ''}
          onChange={(e) => onChange({ ...value, organizationId: e.target.value || undefined })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-fg">{t('eventLog.filters.actor')}</label>
        <input
          className="rounded border px-2 py-1 text-sm"
          placeholder={t('eventLog.filters.actorUuidPlaceholder')}
          value={value.actorUserId ?? ''}
          onChange={(e) => onChange({ ...value, actorUserId: e.target.value || undefined })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-fg">{t('eventLog.filters.since')}</label>
        <input
          className="rounded border px-2 py-1 text-sm"
          type="datetime-local"
          onChange={(e) =>
            onChange({ ...value, since: e.target.value ? new Date(e.target.value).toISOString() : undefined })
          }
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-muted-fg">{t('eventLog.filters.until')}</label>
        <input
          className="rounded border px-2 py-1 text-sm"
          type="datetime-local"
          onChange={(e) =>
            onChange({ ...value, until: e.target.value ? new Date(e.target.value).toISOString() : undefined })
          }
        />
      </div>
    </div>
  );
}
