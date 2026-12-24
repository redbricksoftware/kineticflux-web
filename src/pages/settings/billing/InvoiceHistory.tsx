import { useTranslation } from 'react-i18next';
import { useBillingInvoices } from '@/api/billing/useBilling';
import { formatUsdCents } from '@/lib/format/money';
import { formatShortDate } from '@/lib/spendProjection';
import {
  Section,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  TextLink,
  SecondaryButton,
  LoadingState,
  ErrorState,
  EmptyState,
} from '@/components/ui';

export interface InvoiceHistoryProps {
  orgId: string;
}

// Stripe's fixed invoice-status literal set. An unmapped status (should not
// happen — this list mirrors Stripe's own enum) falls back to the raw value
// rather than a translated string, matching `RunStatusBadge`'s convention for
// an unrecognized status.
const STATUS_KEY: Record<string, string> = {
  draft: 'billing.invoices.status.draft',
  open: 'billing.invoices.status.open',
  paid: 'billing.invoices.status.paid',
  uncollectible: 'billing.invoices.status.uncollectible',
  void: 'billing.invoices.status.void',
};

export function InvoiceHistory({ orgId }: InvoiceHistoryProps) {
  const { t } = useTranslation('settings');
  const invoices = useBillingInvoices(orgId);
  const items = invoices.data?.pages.flatMap((p) => p.items) ?? [];

  if (invoices.isPending) {
    return (
      <Section title={t('billing.invoices.title')}>
        <LoadingState label={t('state.loading')} />
      </Section>
    );
  }

  if (invoices.isError) {
    return (
      <Section title={t('billing.invoices.title')}>
        <ErrorState
          title={t('state.networkError')}
          action={
            <SecondaryButton type="button" onClick={() => void invoices.refetch()}>
              {t('state.retry')}
            </SecondaryButton>
          }
        />
      </Section>
    );
  }

  return (
    <Section title={t('billing.invoices.title')}>
      {items.length === 0 ? (
        <EmptyState title={t('billing.invoices.empty')} />
      ) : (
        <>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('billing.invoices.column.date')}</TableHeader>
                <TableHeader>{t('billing.invoices.column.number')}</TableHeader>
                <TableHeader>{t('billing.invoices.column.amount')}</TableHeader>
                <TableHeader>{t('billing.invoices.column.status')}</TableHeader>
                <TableHeader>{t('billing.invoices.column.actions')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((inv) => {
                const statusKey = STATUS_KEY[inv.status];
                return (
                  <TableRow key={inv.id}>
                    <TableCell>{formatShortDate(new Date(inv.createdAt))}</TableCell>
                    <TableCell>{inv.number ?? '—'}</TableCell>
                    <TableCell>{formatUsdCents(inv.amountDueCents)}</TableCell>
                    <TableCell>{statusKey ? t(statusKey) : inv.status}</TableCell>
                    <TableCell>
                      {inv.hostedInvoiceUrl && /^https:\/\/([a-z0-9-]+\.)*stripe\.com(\/|$)/i.test(inv.hostedInvoiceUrl) ? (
                        <TextLink href={inv.hostedInvoiceUrl} target="_blank" rel="noreferrer">
                          {t('billing.invoices.view')}
                        </TextLink>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {invoices.hasNextPage && (
            <div className="mt-3">
              <SecondaryButton
                type="button"
                disabled={invoices.isFetchingNextPage}
                onClick={() => void invoices.fetchNextPage()}
              >
                {invoices.isFetchingNextPage ? t('billing.invoices.loadingMore') : t('billing.invoices.loadMore')}
              </SecondaryButton>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
