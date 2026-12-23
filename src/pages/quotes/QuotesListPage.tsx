import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useProServiceQuotes } from '@/api/proServiceQuotes/useProServiceQuotes';
import {
  PageHeader,
  LoadingState,
  LoadFailed,
  LoadMore,
  EmptyState,
  DataTable,
  AppLink,
  RefreshFailed,
} from '@/components/ui';
import type { DataTableColumn } from '@/components/ui';

type StatusChip = { labelKey: string; value: QuoteStatusENUM | undefined };
const STATUS_CHIPS: StatusChip[] = [
  { labelKey: 'quotes.list.filter.all', value: undefined },
  { labelKey: 'quotes.list.filter.open', value: QuoteStatusENUM.OPEN },
  { labelKey: 'quotes.list.filter.inProgress', value: QuoteStatusENUM.IN_PROGRESS },
  { labelKey: 'quotes.list.filter.closed', value: QuoteStatusENUM.CLOSED },
];

const QUOTE_STATUS_LABEL_KEYS: Record<QuoteStatusENUM, string> = {
  [QuoteStatusENUM.OPEN]: 'quotes.quoteStatus.OPEN',
  [QuoteStatusENUM.IN_PROGRESS]: 'quotes.quoteStatus.IN_PROGRESS',
  [QuoteStatusENUM.CLOSED]: 'quotes.quoteStatus.CLOSED',
};

export function QuotesListPage() {
  const { t } = useTranslation('runs');
  const orgId = useActiveOrgId();
  const hasOrg = Boolean(orgId);
  const [status, setStatus] = useState<QuoteStatusENUM | undefined>(undefined);

  const query = useProServiceQuotes(orgId, status);
  const { data, isLoading: loading, isError } = query;
  const items: ProServiceQuoteRead[] = data?.pages.flatMap((p) => p.items) ?? [];

  const columns: DataTableColumn<ProServiceQuoteRead>[] = [
    {
      key: 'headlineSummary',
      label: t('quotes.list.column.headline'),
      render: (q) => (
        <AppLink href={`/quotes/${q.id}`}>{q.headlineSummary}</AppLink>
      ),
    },
    {
      key: 'status',
      label: t('quotes.list.column.status'),
      render: (q) => t(QUOTE_STATUS_LABEL_KEYS[q.status]),
    },
    {
      key: 'submittedAt',
      label: t('quotes.list.column.submitted'),
      render: (q) => new Date(q.submittedAt).toLocaleString(),
    },
    {
      key: 'estimate',
      label: t('quotes.list.column.estimate'),
      render: (q) =>
        t('quotes.list.estimateRange', {
          low: q.estimatedMinutesLow,
          high: q.estimatedMinutesHigh,
        }),
    },
  ];

  return (
    <div className="p-6">
      <PageHeader title={t('quotes.page.title')} />

      {!hasOrg && (
        <p className="text-sm text-muted-foreground mb-4">{t('quotes.page.noOrgHint')}</p>
      )}

      <div className="flex gap-2 mb-4">
        {STATUS_CHIPS.map((chip) => (
          // eslint-disable-next-line no-restricted-syntax -- segmented control for status filter; no Catalyst intent equivalent
          <button
            key={chip.labelKey}
            type="button"
            aria-pressed={status === chip.value}
            onClick={() => setStatus(chip.value)}
            className={`px-3 py-1 border rounded text-sm ${
              status === chip.value ? 'bg-blue-100 border-blue-400' : 'hover:bg-gray-50'
            }`}
          >
            {t(chip.labelKey)}
          </button>
        ))}
      </div>

      <RefreshFailed query={query} />
      {isError && !data ? (
        <LoadFailed query={query} title={t('quotes.list.error')} />
      ) : loading ? (
        <LoadingState label={t('quotes.list.loading')} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(q) => q.id}
            emptyState={<EmptyState title={t('quotes.list.noQuotes')} />}
          />
          <div className="mt-4">
            <LoadMore query={query} />
          </div>
        </>
      )}
    </div>
  );
}
