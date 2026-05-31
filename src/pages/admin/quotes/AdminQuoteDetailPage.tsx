import { useState } from 'react';
import { useParams, Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';
import { QuoteCloseReasonENUM } from '@kineticflux/shared-dto/enums/quote-close-reason.enum';
import { useAlertStore } from '@/stores/alertStore';
import {
  useAdminProServiceQuote,
  usePatchAdminProServiceQuote,
} from '@/api/proServiceQuotes/useProServiceQuotes';

export function AdminQuoteDetailPage() {
  const { t } = useTranslation('admin');
  const { id } = useParams<{ id: string }>();

  const { data: quote, isLoading, isError } = useAdminProServiceQuote(id);
  const patchQuote = usePatchAdminProServiceQuote();

  // Seed the editable admin-notes textarea from the loaded quote without a
  // set-state-in-effect. The sentinel starts undefined so the first
  // mount-with-data sync is not skipped (see adjust-state-during-render note).
  const [adminNotes, setAdminNotes] = useState('');
  const [syncedFor, setSyncedFor] = useState<string | undefined>(undefined);
  if (quote && syncedFor !== quote.id) {
    setSyncedFor(quote.id);
    setAdminNotes(quote.adminNotes ?? '');
  }

  const transition = (status: QuoteStatusENUM, closeReason?: QuoteCloseReasonENUM) => {
    if (!id) return;
    patchQuote.mutate(
      { id, body: { status, ...(closeReason ? { closeReason } : {}) } },
      {
        onError: () => {
          useAlertStore.getState().push({
            variant: 'error',
            title: t('quotes.detail.transitionError'),
          });
        },
      },
    );
  };

  const saveAdminNotes = () => {
    if (!id) return;
    patchQuote.mutate(
      { id, body: { adminNotes } },
      {
        onError: () => {
          useAlertStore.getState().push({
            variant: 'error',
            title: t('quotes.detail.saveNotesError'),
          });
        },
      },
    );
  };

  if (isLoading) {
    return <div className="p-6 text-gray-500">{t('quotes.detail.loading')}</div>;
  }

  if (isError || !quote) {
    return (
      <div className="p-6">
        <p className="text-sm text-red-500">{t('quotes.detail.error')}</p>
        <Link to="/admin/quotes" className="mt-2 inline-block text-sm text-blue-600 hover:underline">
          {t('quotes.detail.back')}
        </Link>
      </div>
    );
  }

  const saving = patchQuote.isPending;

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-2xl font-semibold mb-1">{quote.headlineSummary}</h1>
      <p className="text-sm text-gray-600 mb-1">
        {t('quotes.detail.status')} <strong>{quote.status}</strong>
      </p>
      <p className="text-sm text-gray-600 mb-4">
        {t('quotes.detail.org')} {quote.organizationId}
        {quote.organizationName ? ` (${quote.organizationName})` : ''}
      </p>
      <p className="mb-4">
        {t('quotes.detail.estimate')}{' '}
        <strong>
          {t('quotes.detail.estimateRange', { low: quote.estimatedMinutesLow, high: quote.estimatedMinutesHigh })}
        </strong>
      </p>
      <h2 className="font-semibold mt-4 mb-1">{t('quotes.detail.narrative')}</h2>
      <pre className="whitespace-pre-wrap text-sm mb-4 bg-gray-50 p-3 rounded">
        {quote.narrative}
      </pre>
      <div className="flex flex-wrap gap-2 mb-4">
        {quote.status === QuoteStatusENUM.OPEN && (
          <button
            onClick={() => transition(QuoteStatusENUM.IN_PROGRESS)}
            disabled={saving}
            className="px-3 py-1 border rounded text-sm hover:bg-gray-50"
          >
            {t('quotes.detail.markInProgress')}
          </button>
        )}
        {quote.status !== QuoteStatusENUM.CLOSED && (
          <select
            onChange={(e) => {
              const val = e.target.value as QuoteCloseReasonENUM;
              if (val) transition(QuoteStatusENUM.CLOSED, val);
            }}
            disabled={saving}
            defaultValue=""
            className="px-3 py-1 border rounded text-sm"
          >
            <option value="" disabled>
              {t('quotes.detail.closeAs')}
            </option>
            <option value={QuoteCloseReasonENUM.RESOLVED}>{t('quotes.detail.closeResolved')}</option>
            <option value={QuoteCloseReasonENUM.REJECTED_BY_ADMIN}>{t('quotes.detail.closeRejected')}</option>
          </select>
        )}
      </div>
      <h2 className="font-semibold mt-4 mb-1">{t('quotes.detail.adminNotes')}</h2>
      <textarea
        value={adminNotes}
        onChange={(e) => setAdminNotes(e.target.value)}
        rows={4}
        className="w-full border rounded px-2 py-1 text-sm"
      />
      <button
        onClick={saveAdminNotes}
        disabled={saving}
        className="mt-2 px-3 py-1 border rounded text-sm hover:bg-gray-50"
      >
        {saving ? t('quotes.detail.saving') : t('quotes.detail.saveAdminNotes')}
      </button>
    </div>
  );
}
