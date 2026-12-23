import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEventLog, type UseEventLogFilters } from '@/api/platform/useEventLog';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { isUuid } from '@/lib/uuid';
import {
  PageHeader,
  LoadingState,
  EmptyState,
  AppLink,
  Banner,
  Description,
  Field,
  Label,
  Input,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/ui';
import { LoadFailed, LoadMore, RefreshFailed } from '../queryStates';

const wholeIdOrNone = (value: string | undefined) => (value !== undefined && isUuid(value) ? value : undefined);

/** svc answers 400 with only a code for a filter that it does not take. */
const REFUSALS: Readonly<Record<string, string>> = {
  REFINE_QUERY_TOO_BROAD: 'eventLog.tooBroad',
  EVENT_NAME_WILDCARD_INVALID: 'eventLog.wildcardInvalid',
};

function refusalOf(error: unknown): string | undefined {
  const code = (error as { response?: { data?: { code?: string } } } | null)?.response?.data?.code;
  return code === undefined ? undefined : REFUSALS[code];
}

export function EventLogPage() {
  const { t } = useTranslation('platform');
  const [filters, setFilters] = useState<UseEventLogFilters>({});
  // svc compares these with uuid columns, and fails for anything else.
  const query = useEventLog({
    ...filters,
    organizationId: wholeIdOrNone(filters.organizationId),
    actorUserId: wholeIdOrNone(filters.actorUserId),
  });
  const { data, error, isLoading } = query;
  const refusal = refusalOf(error);

  const items = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('eventLog.pageTitle')}
        actions={
          <AppLink href="/platform/logs/tail">
            {t('eventLog.openTail')}
          </AppLink>
        }
      />

      <FiltersBar value={filters} onChange={setFilters} />

      {isLoading && <LoadingState label={t('eventLog.loading')} />}

      {!isLoading && !data &&
        (httpStatusOf(error) === 400 ? (
          <Banner intent="warning" role="alert">{refusal ? t(refusal) : messageFor(error, t)}</Banner>
        ) : (
          <LoadFailed query={query} title={messageFor(error, t)} />
        ))}
      <RefreshFailed query={query} />

      {data && items.length === 0 && (
        <EmptyState title={t('eventLog.emptyState')} />
      )}

      {items.length > 0 && (
        <div className="overflow-x-auto">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('eventLog.columns.when')}</TableHeader>
                <TableHeader>{t('eventLog.columns.event')}</TableHeader>
                <TableHeader>{t('eventLog.columns.org')}</TableHeader>
                <TableHeader>{t('eventLog.columns.actor')}</TableHeader>
                <TableHeader>{t('eventLog.columns.status')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-xs whitespace-nowrap">
                    {new Date(row.occurredAt).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-xs font-mono">{row.eventName}</TableCell>
                  <TableCell className="text-xs">
                    {row.organization?.name ?? (
                      <span className="text-zinc-400">{t('eventLog.platformPlaceholder')}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    {row.actor?.email ?? (
                      <span className="text-zinc-400">{t('eventLog.systemPlaceholder')}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <span className="px-2 py-0.5 rounded bg-zinc-100 text-xs dark:bg-zinc-800">
                      {t(`eventLog.redactionStatus.${row.redactionStatus}`)}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <LoadMore query={query} />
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
    <div className="flex flex-wrap gap-2 rounded border border-zinc-200 p-3 dark:border-white/10">
      <Field>
        <Label className="text-xs">{t('eventLog.filters.eventName')}</Label>
        <Input
          placeholder={t('eventLog.filters.eventNamePlaceholder')}
          value={value.eventName ?? ''}
          onChange={(e) => onChange({ ...value, eventName: e.target.value || undefined })}
        />
      </Field>
      <Field>
        <Label className="text-xs">{t('eventLog.filters.organization')}</Label>
        <Input
          placeholder={t('eventLog.filters.orgUuidPlaceholder')}
          value={value.organizationId ?? ''}
          onChange={(e) => onChange({ ...value, organizationId: e.target.value.trim() || undefined })}
        />
        {value.organizationId && !isUuid(value.organizationId) && <Description className="text-xs">{t('common.wholeId')}</Description>}
      </Field>
      <Field>
        <Label className="text-xs">{t('eventLog.filters.actor')}</Label>
        <Input
          placeholder={t('eventLog.filters.actorUuidPlaceholder')}
          value={value.actorUserId ?? ''}
          onChange={(e) => onChange({ ...value, actorUserId: e.target.value.trim() || undefined })}
        />
        {value.actorUserId && !isUuid(value.actorUserId) && <Description className="text-xs">{t('common.wholeId')}</Description>}
      </Field>
      <Field>
        <Label className="text-xs">{t('eventLog.filters.since')}</Label>
        <Input
          type="datetime-local"
          onChange={(e) =>
            onChange({ ...value, since: e.target.value ? new Date(e.target.value).toISOString() : undefined })
          }
        />
      </Field>
      <Field>
        <Label className="text-xs">{t('eventLog.filters.until')}</Label>
        <Input
          type="datetime-local"
          onChange={(e) =>
            onChange({ ...value, until: e.target.value ? new Date(e.target.value).toISOString() : undefined })
          }
        />
      </Field>
    </div>
  );
}
