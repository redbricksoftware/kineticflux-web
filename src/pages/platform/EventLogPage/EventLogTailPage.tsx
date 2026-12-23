import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UseEventLogStreamFilters, StreamStatus } from '../../../api/platform/useEventLogStream';
import { useEventLogStream } from '../../../api/platform/useEventLogStream';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { PageHeader, Field, Label, Input } from '@/components/ui';

// WEB-PERF-012: filter inputs are debounced before being committed to the
// `filters` object that drives useEventLogStream — that hook re-opens the SSE
// connection on every reference change, so an undebounced per-keystroke
// commit was tearing down and reopening the live stream on each character.
const FILTER_DEBOUNCE_MS = 400;

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function statusKey(status: StreamStatus): string {
  return `eventLog.tail${capitalizeFirst(status)}` as const;
}

export function EventLogTailPage() {
  const { t } = useTranslation('platform');
  const [eventNameInput, setEventNameInput] = useState('');
  const [orgInput, setOrgInput] = useState('');
  const [actorInput, setActorInput] = useState('');
  const [redactionInput, setRedactionInput] = useState('');

  const eventName = useDebouncedValue(eventNameInput, FILTER_DEBOUNCE_MS);
  const organizationId = useDebouncedValue(orgInput, FILTER_DEBOUNCE_MS);
  const actorUserId = useDebouncedValue(actorInput, FILTER_DEBOUNCE_MS);
  const redactionStatus = useDebouncedValue(redactionInput, FILTER_DEBOUNCE_MS);

  const filters = useMemo<UseEventLogStreamFilters>(
    () => ({
      eventName: eventName || undefined,
      organizationId: organizationId || undefined,
      actorUserId: actorUserId || undefined,
      redactionStatus: redactionStatus || undefined,
    }),
    [eventName, organizationId, actorUserId, redactionStatus],
  );

  const { entries, status } = useEventLogStream(filters);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('eventLog.tailTitle')}
        actions={
          <span role="status" className={status === 'error' ? 'text-sm text-destructive' : 'text-sm text-zinc-500'}>{t(statusKey(status))}</span>
        }
      />

      <div className="grid grid-cols-4 gap-2 text-sm">
        <Field>
          <Label className="sr-only">{t('eventLog.filters.eventNamePlaceholder')}</Label>
          <Input
            placeholder={t('eventLog.filters.eventNamePlaceholder')}
            onChange={(e) => setEventNameInput(e.target.value)}
          />
        </Field>
        <Field>
          <Label className="sr-only">{t('eventLog.filters.orgUuidPlaceholder')}</Label>
          <Input
            placeholder={t('eventLog.filters.orgUuidPlaceholder')}
            onChange={(e) => setOrgInput(e.target.value)}
          />
        </Field>
        <Field>
          <Label className="sr-only">{t('eventLog.filters.actorUuidPlaceholder')}</Label>
          <Input
            placeholder={t('eventLog.filters.actorUuidPlaceholder')}
            onChange={(e) => setActorInput(e.target.value)}
          />
        </Field>
        <Field>
          <Label className="sr-only">{t('eventLog.tailFilterRedactionStatus')}</Label>
          <Input
            placeholder={t('eventLog.tailFilterRedactionStatus')}
            onChange={(e) => setRedactionInput(e.target.value)}
          />
        </Field>
      </div>

      <ul className="text-sm font-mono space-y-1">
        {entries.map((entry) =>
          entry.kind === 'log' ? (
            // The stream has only the ids; what is loaded after a lost connection has the names too (web-052-05).
            <li key={entry.row.id} className="border-b border-zinc-100 py-1 dark:border-white/5">
              <span className="text-zinc-500">
                {new Date(entry.row.occurredAt).toLocaleTimeString()}
              </span>{' '}
              <span className="text-blue-700 dark:text-blue-400">{entry.row.eventName}</span>{' '}
              <span className="text-zinc-600 dark:text-zinc-400">{entry.row.organization?.name ?? entry.row.organizationId ?? '—'}</span>{' '}
              <span className="text-zinc-600 dark:text-zinc-400">{entry.row.actor?.email ?? entry.row.actorUserId ?? '—'}</span>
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
