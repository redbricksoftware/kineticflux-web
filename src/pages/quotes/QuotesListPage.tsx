import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesApi } from '@/api/proServiceQuotes';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/dist/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/quote-status.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';

type StatusChip = { labelKey: string; value: QuoteStatusENUM | undefined };
const STATUS_CHIPS: StatusChip[] = [
  { labelKey: 'quotes.list.filter.all', value: undefined },
  { labelKey: 'quotes.list.filter.open', value: QuoteStatusENUM.OPEN },
  { labelKey: 'quotes.list.filter.inProgress', value: QuoteStatusENUM.IN_PROGRESS },
  { labelKey: 'quotes.list.filter.closed', value: QuoteStatusENUM.CLOSED },
];

export function QuotesListPage() {
  const { t } = useTranslation('runs');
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
      <h1 className="text-2xl font-semibold mb-4">{t('quotes.page.title')}</h1>
      <div className="flex gap-2 mb-4">
        {STATUS_CHIPS.map((chip) => (
          <button
            key={chip.labelKey}
            onClick={() => setStatus(chip.value)}
            className={`px-3 py-1 border rounded text-sm ${
              status === chip.value ? 'bg-blue-100 border-blue-400' : 'hover:bg-gray-50'
            }`}
          >
            {t(chip.labelKey)}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="text-gray-500">{t('quotes.list.loading')}</p>
      ) : items.length === 0 ? (
        <p className="text-gray-500">{t('quotes.list.noQuotes')}</p>
      ) : (
        <table className="w-full border text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-3 py-2">{t('quotes.list.column.headline')}</th>
              <th className="text-left px-3 py-2">{t('quotes.list.column.status')}</th>
              <th className="text-left px-3 py-2">{t('quotes.list.column.submitted')}</th>
              <th className="text-left px-3 py-2">{t('quotes.list.column.estimate')}</th>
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
                  {t('quotes.list.estimateRange', { low: q.estimatedMinutesLow, high: q.estimatedMinutesHigh })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
