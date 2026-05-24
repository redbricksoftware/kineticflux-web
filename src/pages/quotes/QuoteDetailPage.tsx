import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesApi } from '@/api/proServiceQuotes';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/dist/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/quote-status.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';

export function QuoteDetailPage() {
  const { t } = useTranslation('runs');
  const orgId = useActiveOrgId();
  const userId = useAuthStore((s) => s.user?.userId);
  const { id } = useParams<{ id: string }>();
  const [quote, setQuote] = useState<ProServiceQuoteRead | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!orgId || !id) return;
    proServiceQuotesApi.get(orgId, id).then(setQuote);
  }, [orgId, id]);

  const onCancel = async () => {
    if (!orgId || !id) return;
    setCancelling(true);
    try {
      const updated = await proServiceQuotesApi.patch(orgId, id, {
        status: QuoteStatusENUM.CLOSED,
      });
      setQuote(updated);
    } finally {
      setCancelling(false);
    }
  };

  if (!quote) return <div className="p-6 text-gray-500">{t('quotes.detail.loading')}</div>;

  const canCancel =
    quote.status === QuoteStatusENUM.OPEN && quote.requesterUserId === userId;

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-2xl font-semibold mb-2">{quote.headlineSummary}</h1>
      <p className="text-sm text-gray-600 mb-1">
        {t('quotes.detail.status')} <strong>{quote.status}</strong>
      </p>
      <p className="text-sm text-gray-600 mb-4">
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
      <h2 className="font-semibold mt-4 mb-1">{t('quotes.detail.narrative')}</h2>
      <pre className="whitespace-pre-wrap text-sm mb-4 bg-gray-50 p-3 rounded">
        {quote.narrative}
      </pre>
      {quote.orgNotes && (
        <>
          <h2 className="font-semibold mt-4 mb-1">{t('quotes.detail.notes')}</h2>
          <pre className="whitespace-pre-wrap text-sm mb-4 bg-gray-50 p-3 rounded">
            {quote.orgNotes}
          </pre>
        </>
      )}
      {canCancel && (
        <button
          onClick={onCancel}
          disabled={cancelling}
          className="px-4 py-2 border rounded text-sm hover:bg-gray-50"
        >
          {cancelling ? t('quotes.detail.cancelling') : t('quotes.detail.cancelRequest')}
        </button>
      )}
    </div>
  );
}
