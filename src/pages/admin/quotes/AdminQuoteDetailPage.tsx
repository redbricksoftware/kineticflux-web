import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { proServiceQuotesAdminApi } from '@/api/proServiceQuotes';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/dist/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/quote-status.enum';
import { QuoteCloseReasonENUM } from '@kineticflux/shared-dto/dist/shared/enums/quote-close-reason.enum';

export function AdminQuoteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [quote, setQuote] = useState<ProServiceQuoteRead | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    proServiceQuotesAdminApi.get(id).then((q) => {
      setQuote(q);
      setAdminNotes(q.adminNotes ?? '');
    });
  }, [id]);

  const transition = async (
    status: QuoteStatusENUM,
    closeReason?: QuoteCloseReasonENUM,
  ) => {
    if (!id) return;
    const updated = await proServiceQuotesAdminApi.patch(id, {
      status,
      ...(closeReason ? { closeReason } : {}),
    });
    setQuote(updated);
  };

  const saveAdminNotes = async () => {
    if (!id) return;
    setSaving(true);
    try {
      const updated = await proServiceQuotesAdminApi.patch(id, { adminNotes });
      setQuote(updated);
    } finally {
      setSaving(false);
    }
  };

  if (!quote) return <div className="p-6 text-gray-500">Loading…</div>;

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-2xl font-semibold mb-1">{quote.headlineSummary}</h1>
      <p className="text-sm text-gray-600 mb-1">
        Status: <strong>{quote.status}</strong>
      </p>
      <p className="text-sm text-gray-600 mb-4">
        Org: {quote.organizationId}
        {quote.organizationName ? ` (${quote.organizationName})` : ''}
      </p>
      <p className="mb-4">
        Estimate:{' '}
        <strong>
          {quote.estimatedMinutesLow}–{quote.estimatedMinutesHigh} min
        </strong>
      </p>
      <h2 className="font-semibold mt-4 mb-1">Narrative</h2>
      <pre className="whitespace-pre-wrap text-sm mb-4 bg-gray-50 p-3 rounded">
        {quote.narrative}
      </pre>
      <div className="flex flex-wrap gap-2 mb-4">
        {quote.status === QuoteStatusENUM.OPEN && (
          <button
            onClick={() => transition(QuoteStatusENUM.IN_PROGRESS)}
            className="px-3 py-1 border rounded text-sm hover:bg-gray-50"
          >
            Mark in-progress
          </button>
        )}
        {quote.status !== QuoteStatusENUM.CLOSED && (
          <select
            onChange={(e) => {
              const val = e.target.value as QuoteCloseReasonENUM;
              if (val) transition(QuoteStatusENUM.CLOSED, val);
            }}
            defaultValue=""
            className="px-3 py-1 border rounded text-sm"
          >
            <option value="" disabled>
              Close as…
            </option>
            <option value={QuoteCloseReasonENUM.RESOLVED}>Resolved</option>
            <option value={QuoteCloseReasonENUM.REJECTED_BY_ADMIN}>Rejected by admin</option>
          </select>
        )}
      </div>
      <h2 className="font-semibold mt-4 mb-1">Admin notes</h2>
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
        {saving ? 'Saving…' : 'Save admin notes'}
      </button>
    </div>
  );
}
