import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';
import { useAdminProServiceQuotes } from '@/api/proServiceQuotes/useProServiceQuotes';
import {
  PageHeader,
  Input,
  AppLink,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  LoadingState,
  EmptyState,
  ErrorState,
  Badge,
  SecondaryButton,
} from '@/components/ui';

// Status chip values — labels resolved at render time via t() (PATTERN-ENUMLABEL).
const STATUS_CHIP_VALUES: Array<QuoteStatusENUM | undefined> = [
  undefined,
  QuoteStatusENUM.OPEN,
  QuoteStatusENUM.IN_PROGRESS,
  QuoteStatusENUM.CLOSED,
];

export function AdminQuotesListPage() {
  const { t } = useTranslation('admin');
  const [status, setStatus] = useState<QuoteStatusENUM | undefined>(undefined);
  const [orgFilter, setOrgFilter] = useState<string>('');

  const { data, isLoading: loading, isError, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = useAdminProServiceQuotes(
    status,
    orgFilter || undefined,
  );
  const items: ProServiceQuoteRead[] = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="p-6">
      <PageHeader title={t('quotes.page.title')} />
      <div className="flex flex-wrap gap-2 mb-4">
        <Input
          placeholder={t('quotes.list.filterByOrgId')}
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          className="max-w-xs"
        />
        {STATUS_CHIP_VALUES.map((chipValue) => {
          const label = chipValue === undefined
            ? t('quotes.list.statusAll')
            : t(`quoteStatus.${chipValue}`);
          return (
            // eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control for status filter; no Catalyst intent equivalent
            <button
              key={label}
              type="button"
              onClick={() => setStatus(chipValue)}
              aria-pressed={status === chipValue}
              className={`px-3 py-1 border rounded text-sm ${
                status === chipValue
                  ? 'bg-primary/10 border-primary/40 text-primary'
                  : 'hover:bg-muted'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {isError && !data ? (
        <ErrorState title={t('quotes.list.error')} />
      ) : loading ? (
        <LoadingState label={t('quotes.list.loading')} />
      ) : items.length === 0 ? (
        <EmptyState title={t('quotes.list.noQuotes')} />
      ) : (
        <>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>{t('quotes.list.column.headline')}</TableHeader>
              <TableHeader>{t('quotes.list.column.org')}</TableHeader>
              <TableHeader>{t('quotes.list.column.status')}</TableHeader>
              <TableHeader>{t('quotes.list.column.assigned')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((q) => (
              <TableRow key={q.id}>
                <TableCell>
                  <AppLink href={`/admin/quotes/${q.id}`}>
                    {q.headlineSummary}
                  </AppLink>
                </TableCell>
                <TableCell>{q.organizationId}</TableCell>
                <TableCell>
                  <Badge color="zinc">{t(`quoteStatus.${q.status}`)}</Badge>
                </TableCell>
                <TableCell>{q.assignedAdminUserId ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {isFetchNextPageError && <p role="alert" className="mt-2 text-sm text-destructive">{t('quotes.list.error')}</p>}
        {hasNextPage && (
          <SecondaryButton type="button" className="mt-4" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? t('quotes.list.loading') : t('quotes.list.loadMore')}
          </SecondaryButton>
        )}
        </>
      )}
    </div>
  );
}
