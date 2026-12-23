import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import {
  useProServiceQuote,
  usePatchProServiceQuote,
  httpStatusOf,
} from '@/api/proServiceQuotes/useProServiceQuotes';
import {
  PageHeader,
  LoadingState,
  ErrorState,
  LoadFailed,
  AppLink,
  DeleteButton,
  Heading,
  RefreshFailed,
} from '@/components/ui';

export function QuoteDetailPage() {
  const { t } = useTranslation('runs');
  const orgId = useActiveOrgId();
  const userId = useAuthStore((s) => s.user?.userId);
  const { id } = useParams<{ id: string }>();

  const query = useProServiceQuote(orgId, id);
  const { data: quote, isLoading, error } = query;
  const patchQuote = usePatchProServiceQuote();

  const onCancel = () => {
    if (!orgId || !id) return;
    patchQuote.mutate(
      { orgId, id, body: { status: QuoteStatusENUM.CLOSED } },
      {
        onError: (err) => {
          useAlertStore.getState().push({
            variant: 'error',
            title: t('quotes.detail.cancelError'),
            description: refusalReasonOf(err, t),
          });
        },
      },
    );
  };

  if (isLoading) {
    return <LoadingState label={t('quotes.detail.loading')} />;
  }

  if (!quote) {
    const notFound = httpStatusOf(error) === 404;
    return (
      <div className="p-6">
        {notFound ? <ErrorState title={t('quotes.detail.notFound')} /> : <LoadFailed query={query} title={t('quotes.detail.error')} />}
        <AppLink href="/quotes" className="mt-2 inline-block text-sm">{t('quotes.detail.back')}</AppLink>
      </div>
    );
  }

  const canCancel =
    quote.status === QuoteStatusENUM.OPEN && quote.requesterUserId === userId;
  const cancelling = patchQuote.isPending;

  return (
    <div className="p-6 max-w-3xl">
      <RefreshFailed query={query} />
      <PageHeader title={quote.headlineSummary} />
      <p className="text-sm text-muted-fg mb-1">
        {t('quotes.detail.status')} <strong>{t(`quotes.quoteStatus.${quote.status}`)}</strong>
      </p>
      <p className="text-sm text-muted-fg mb-4">
        {t('quotes.detail.submitted')} {new Date(quote.submittedAt).toLocaleString()}
      </p>
      <p className="mb-4">
        {t('quotes.detail.estimate')}{' '}
        <strong>
          {t('quotes.detail.estimateRange', { low: quote.estimatedMinutesLow, high: quote.estimatedMinutesHigh })}
        </strong>
        {quote.rateLowPerHour !== null && quote.rateHighPerHour !== null && (
          <>
            {' '}
            {t('quotes.detail.costRange')}{' '}
            <strong>
              {t('quotes.detail.costRangeValue', { low: quote.rateLowPerHour, high: quote.rateHighPerHour })}
            </strong>
          </>
        )}
      </p>
      <Heading level={2} className="mt-4 mb-1">{t('quotes.detail.narrative')}</Heading>
      <pre className="whitespace-pre-wrap text-sm mb-4 bg-muted p-3 rounded">
        {quote.narrative}
      </pre>
      {quote.orgNotes && (
        <>
          <Heading level={2} className="mt-4 mb-1">{t('quotes.detail.notes')}</Heading>
          <pre className="whitespace-pre-wrap text-sm mb-4 bg-muted p-3 rounded">
            {quote.orgNotes}
          </pre>
        </>
      )}
      {canCancel && (
        <DeleteButton
          type="button"
          onClick={onCancel}
          disabled={cancelling}
        >
          {cancelling ? t('quotes.detail.cancelling') : t('quotes.detail.cancelRequest')}
        </DeleteButton>
      )}
    </div>
  );
}
