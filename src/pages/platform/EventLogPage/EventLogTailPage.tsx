import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UseEventLogStreamFilters, StreamStatus } from '../../../api/platform/useEventLogStream';
import { useEventLogStream } from '../../../api/platform/useEventLogStream';

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function statusKey(status: StreamStatus): string {
  return `eventLog.tail${capitalizeFirst(status)}` as const;
}

export function EventLogTailPage() {
  const { t } = useTranslation('platform');
  const [filters, setFilters] = useState<UseEventLogStreamFilters>({});
  const { entries, status } = useEventLogStream(filters);

  return (
    <div className="p-6">
      <header className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold">{t('eventLog.tailTitle')}</h1>
        <span className="text-sm text-gray-600">{t(statusKey(status))}</span>
      </header>

      <div className="grid grid-cols-4 gap-2 text-sm mb-4">
        <input
          className="border rounded px-2 py-1"
          placeholder={t('eventLog.filters.eventNamePlaceholder')}
          onChange={(e) =>
            setFilters((f) => ({ ...f, eventName: e.target.value || undefined }))
          }
        />
        <input
          className="border rounded px-2 py-1"
          placeholder={t('eventLog.filters.orgUuidPlaceholder')}
          onChange={(e) =>
            setFilters((f) => ({ ...f, organizationId: e.target.value || undefined }))
          }
        />
        <input
          className="border rounded px-2 py-1"
          placeholder={t('eventLog.filters.actorUuidPlaceholder')}
          onChange={(e) =>
            setFilters((f) => ({ ...f, actorUserId: e.target.value || undefined }))
          }
        />
        <input
          className="border rounded px-2 py-1"
          placeholder={t('eventLog.tailFilterRedactionStatus')}
          onChange={(e) =>
            setFilters((f) => ({ ...f, redactionStatus: e.target.value || undefined }))
          }
        />
      </div>

      <ul className="text-sm font-mono space-y-1">
        {entries.map((entry, i) =>
          entry.kind === 'log' ? (
            <li key={i} className="border-b py-1">
              <span className="text-gray-500">
                {new Date(entry.row.occurredAt).toLocaleTimeString()}
              </span>{' '}
              <span className="text-blue-700">{entry.row.eventName}</span>{' '}
              <span className="text-gray-600">{entry.row.organization?.name ?? '—'}</span>{' '}
              <span className="text-gray-600">{entry.row.actor?.email ?? '—'}</span>
            </li>
          ) : (
            <li key={i} className="text-amber-700 italic border-b py-1">
              {t('eventLog.gapMarker', { count: entry.droppedCount })}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
