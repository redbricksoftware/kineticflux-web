import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { proServiceQuotesApi } from '@/api/proServiceQuotes';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/dist/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/quote-status.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';

const STATUS_CHIPS: Array<{ label: string; value: QuoteStatusENUM | undefined }> = [
  { label: 'All', value: undefined },
  { label: 'Open', value: QuoteStatusENUM.OPEN },
  { label: 'In progress', value: QuoteStatusENUM.IN_PROGRESS },
  { label: 'Closed', value: QuoteStatusENUM.CLOSED },
];

export function QuotesListPage() {
  const orgId = useActiveOrgId();
  const [items, setItems] = useState<ProServiceQuoteRead[]>([]);
  const [status, setStatus] = useState<QuoteStatusENUM | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    setLoading(true);
    proServiceQuotesApi
      .list(orgId, { status })
      .then((r) => setItems(r.items))
      .finally(() => setLoading(false));
  }, [orgId, status]);

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold mb-4">Pro-service quotes</h1>
      <div className="flex gap-2 mb-4">
        {STATUS_CHIPS.map((chip) => (
          <button
            key={chip.label}
            onClick={() => setStatus(chip.value)}
            className={`px-3 py-1 border rounded text-sm ${
              status === chip.value ? 'bg-blue-100 border-blue-400' : 'hover:bg-gray-50'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="text-gray-500">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-gray-500">No quotes found.</p>
      ) : (
        <table className="w-full border text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-3 py-2">Headline</th>
              <th className="text-left px-3 py-2">Status</th>
              <th className="text-left px-3 py-2">Submitted</th>
              <th className="text-left px-3 py-2">Estimate</th>
            </tr>
          </thead>
          <tbody>
            {items.map((q) => (
              <tr key={q.id} className="border-t hover:bg-gray-50">
                <td className="px-3 py-2">
                  <Link to={`/quotes/${q.id}`} className="text-blue-600 hover:underline">
                    {q.headlineSummary}
                  </Link>
                </td>
                <td className="px-3 py-2">{q.status}</td>
                <td className="px-3 py-2">{new Date(q.submittedAt).toLocaleString()}</td>
                <td className="px-3 py-2">
                  {q.estimatedMinutesLow}–{q.estimatedMinutesHigh} min
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
