import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesAdminApi } from '@/api/proServiceQuotes';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/dist/pro-service-quote/dto/pro-service-quote-read.dto';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/quote-status.enum';

const STATUS_CHIPS: Array<{ label: string; value: QuoteStatusENUM | undefined }> = [
  { label: 'All', value: undefined },
  { label: 'Open', value: QuoteStatusENUM.OPEN },
  { label: 'In progress', value: QuoteStatusENUM.IN_PROGRESS },
  { label: 'Closed', value: QuoteStatusENUM.CLOSED },
];

export function AdminQuotesListPage() {
  const { t } = useTranslation('admin');
  const [items, setItems] = useState<ProServiceQuoteRead[]>([]);
  const [status, setStatus] = useState<QuoteStatusENUM | undefined>(undefined);
  const [orgFilter, setOrgFilter] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    proServiceQuotesAdminApi
      .list({ status, orgId: orgFilter || undefined })
      .then((r) => setItems(r.items))
      .finally(() => setLoading(false));
  }, [status, orgFilter]);

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold mb-4">{t('quotes.page.title')}</h1>
      <div className="flex flex-wrap gap-2 mb-4">
        <input
          placeholder={t('quotes.list.filterByOrgId')}
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          className="border rounded px-2 py-1 text-sm"
        />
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
        <p className="text-gray-500">{t('quotes.list.loading')}</p>
      ) : items.length === 0 ? (
        <p className="text-gray-500">{t('quotes.list.noQuotes')}</p>
      ) : (
        <table className="w-full border text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-3 py-2">{t('quotes.list.column.headline')}</th>
              <th className="text-left px-3 py-2">{t('quotes.list.column.org')}</th>
              <th className="text-left px-3 py-2">{t('quotes.list.column.status')}</th>
              <th className="text-left px-3 py-2">{t('quotes.list.column.assigned')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((q) => (
              <tr key={q.id} className="border-t hover:bg-gray-50">
                <td className="px-3 py-2">
                  <Link to={`/admin/quotes/${q.id}`} className="text-blue-600 hover:underline">
                    {q.headlineSummary}
                  </Link>
                </td>
                <td className="px-3 py-2">{q.organizationId}</td>
                <td className="px-3 py-2">{q.status}</td>
                <td className="px-3 py-2">{q.assignedAdminUserId ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
