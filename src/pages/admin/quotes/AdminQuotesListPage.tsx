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
} from '@/components/ui';

const STATUS_CHIPS: Array<{ label: string; value: QuoteStatusENUM | undefined }> = [
  { label: 'All', value: undefined },
  { label: 'Open', value: QuoteStatusENUM.OPEN },
  { label: 'In progress', value: QuoteStatusENUM.IN_PROGRESS },
  { label: 'Closed', value: QuoteStatusENUM.CLOSED },
];

export function AdminQuotesListPage() {
  const { t } = useTranslation('admin');
  const [status, setStatus] = useState<QuoteStatusENUM | undefined>(undefined);
  const [orgFilter, setOrgFilter] = useState<string>('');

  const { data, isLoading: loading, isError } = useAdminProServiceQuotes(
    status,
    orgFilter || undefined,
  );
  const items: ProServiceQuoteRead[] = data ?? [];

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
        {STATUS_CHIPS.map((chip) => (
          // eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control for status filter; no Catalyst intent equivalent
          <button
            key={chip.label}
            type="button"
            onClick={() => setStatus(chip.value)}
            aria-pressed={status === chip.value}
            className={`px-3 py-1 border rounded text-sm ${
              status === chip.value ? 'bg-blue-100 border-blue-400' : 'hover:bg-gray-50'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {isError ? (
        <ErrorState title={t('quotes.list.error')} />
      ) : loading ? (
        <LoadingState label={t('quotes.list.loading')} />
      ) : items.length === 0 ? (
        <EmptyState title={t('quotes.list.noQuotes')} />
      ) : (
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
                  <Badge color="zinc">{q.status}</Badge>
                </TableCell>
                <TableCell>{q.assignedAdminUserId ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
