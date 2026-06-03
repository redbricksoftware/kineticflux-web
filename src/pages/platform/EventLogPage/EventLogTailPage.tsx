import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UseEventLogStreamFilters, StreamStatus } from '../../../api/platform/useEventLogStream';
import { useEventLogStream } from '../../../api/platform/useEventLogStream';
import { PageHeader, Field, Label, Input } from '@/components/ui';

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
    <div className="space-y-4">
      <PageHeader
        title={t('eventLog.tailTitle')}
        actions={
          <span className="text-sm text-zinc-500">{t(statusKey(status))}</span>
        }
      />

      <div className="grid grid-cols-4 gap-2 text-sm">
        <Field>
          <Label className="sr-only">{t('eventLog.filters.eventNamePlaceholder')}</Label>
          <Input
            placeholder={t('eventLog.filters.eventNamePlaceholder')}
            onChange={(e) =>
              setFilters((f) => ({ ...f, eventName: e.target.value || undefined }))
            }
          />
        </Field>
        <Field>
          <Label className="sr-only">{t('eventLog.filters.orgUuidPlaceholder')}</Label>
          <Input
            placeholder={t('eventLog.filters.orgUuidPlaceholder')}
            onChange={(e) =>
              setFilters((f) => ({ ...f, organizationId: e.target.value || undefined }))
            }
          />
        </Field>
        <Field>
          <Label className="sr-only">{t('eventLog.filters.actorUuidPlaceholder')}</Label>
          <Input
            placeholder={t('eventLog.filters.actorUuidPlaceholder')}
            onChange={(e) =>
              setFilters((f) => ({ ...f, actorUserId: e.target.value || undefined }))
            }
          />
        </Field>
        <Field>
          <Label className="sr-only">{t('eventLog.tailFilterRedactionStatus')}</Label>
          <Input
            placeholder={t('eventLog.tailFilterRedactionStatus')}
            onChange={(e) =>
              setFilters((f) => ({ ...f, redactionStatus: e.target.value || undefined }))
            }
          />
        </Field>
      </div>

      <ul className="text-sm font-mono space-y-1">
        {entries.map((entry) =>
          entry.kind === 'log' ? (
            <li key={entry.row.id} className="border-b border-zinc-100 py-1 dark:border-white/5">
              <span className="text-zinc-500">
                {new Date(entry.row.occurredAt).toLocaleTimeString()}
              </span>{' '}
              <span className="text-blue-700 dark:text-blue-400">{entry.row.eventName}</span>{' '}
              <span className="text-zinc-600 dark:text-zinc-400">{entry.row.organization?.name ?? '—'}</span>{' '}
              <span className="text-zinc-600 dark:text-zinc-400">{entry.row.actor?.email ?? '—'}</span>
            </li>
          ) : (
            <li key={`gap-${entry.at}`} className="text-amber-700 italic border-b border-zinc-100 py-1 dark:border-white/5 dark:text-amber-400">
              {t('eventLog.gapMarker', { count: entry.droppedCount })}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
