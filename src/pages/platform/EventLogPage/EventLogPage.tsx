import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEventLog, type UseEventLogFilters } from '@/api/platform/useEventLog';
import { messageFor } from '@/lib/httpError';
import {
  PageHeader,
  LoadingState,
  EmptyState,
  SecondaryButton,
  AppLink,
  Banner,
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

export function EventLogPage() {
  const { t } = useTranslation('platform');
  const [filters, setFilters] = useState<UseEventLogFilters>({});
  const { data, error, fetchNextPage, hasNextPage, isFetching, isLoading } = useEventLog(filters);

  if (error) {
    if ((error as { response?: { status?: number } })?.response?.status === 400) {
      return (
        <div className="p-6">
          <Banner intent="warning">{t('eventLog.tooBroad')}</Banner>
        </div>
      );
    }
    return (
      <div className="p-6">
        <Banner intent="danger" role="alert">{messageFor(error, t)}</Banner>
      </div>
    );
  }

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

      {!isLoading && items.length === 0 && (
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

      {hasNextPage && (
        <SecondaryButton
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetching}
        >
          {isFetching ? t('eventLog.loading') : t('eventLog.loadMore')}
        </SecondaryButton>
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
          onChange={(e) => onChange({ ...value, organizationId: e.target.value || undefined })}
        />
      </Field>
      <Field>
        <Label className="text-xs">{t('eventLog.filters.actor')}</Label>
        <Input
          placeholder={t('eventLog.filters.actorUuidPlaceholder')}
          value={value.actorUserId ?? ''}
          onChange={(e) => onChange({ ...value, actorUserId: e.target.value || undefined })}
        />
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
